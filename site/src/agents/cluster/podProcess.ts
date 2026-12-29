/**
 * A command running in a pod, over the Kubernetes API's exec, in the shape of a child process, which is what the
 * Site's code for its harnesses reads and writes. Like `docker exec`, ending this end does not end the command: its
 * input closes, and what must stop is stopped inside the pod (runtime/conversationProcesses.ts).
 *
 * Each message is a channel's number and its bytes: 0 input, 1 output, 2 error output, 3 how the command ended.
 */
import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { Readable, Writable } from 'node:stream'
import type WebSocket from 'ws'
import type { ClusterApi, Status } from './api'

const [INPUT, OUTPUT, ERRORS, ENDED, CLOSE] = [0, 1, 2, 3, 255]
/** A quiet command is not a lost connection: a ping unanswered by the next one is. */
const PING_MS = 30_000
const CHECK_MS = 10_000

/** The command may still run: only the connection to it is gone. */
export class LineLost extends Error {}

export function execPath(namespace: string, pod: string, container: string, command: readonly string[], input: boolean): string {
  const query = new URLSearchParams({ container, stdout: 'true', stderr: 'true', stdin: String(input), tty: 'false' })
  for (const part of command) query.append('command', part)
  return `/api/v1/namespaces/${namespace}/pods/${pod}/exec?${query}`
}

/** The command's exit code, from the API's last word on it; null when it says something else went wrong. */
export function exitCodeOf(status: Status): number | null {
  if (status.status === 'Success') return 0
  const code = status.reason === 'NonZeroExitCode' ? status.details?.causes?.find(c => c.reason === 'ExitCode')?.message : undefined
  return code !== undefined && /^\d+$/.test(code) ? Number(code) : null
}

export class PodProcess extends EventEmitter {
  readonly pid = undefined
  readonly stdin: Writable
  readonly stdout: Readable
  readonly stderr: Readable
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null
  killed = false
  private done = false
  private answered = true
  private wasOpen = false
  private wasCut = false
  private why = 'it closed'
  private readonly full = new Set<Readable>()
  private readonly opened: Promise<void>
  private readonly pinging: NodeJS.Timeout

  /** `first` goes in on the command's input before anything written to `stdin`. */
  constructor(private readonly socket: WebSocket, first?: Buffer, signal?: AbortSignal) {
    super()
    const output = () => new Readable({ read: () => {} })
    this.stdout = output()
    this.stderr = output()
    for (const stream of [this.stdout, this.stderr]) {
      stream._read = () => { if (this.full.delete(stream) && !this.full.size) this.socket.resume() }
    }
    this.opened = new Promise((resolve, reject) => {
      socket.once('open', () => {
        this.wasOpen = true
        this.emit('spawn')
        if (first) this.send(INPUT, first).then(resolve, reject)
        else resolve()
      })
      socket.once('close', () => reject(new Error('The command has ended')))
    })
    this.opened.catch(() => {})
    this.stdin = new Writable({
      write: (chunk: Buffer, _encoding, done) => { this.opened.then(() => this.send(INPUT, chunk)).then(() => done(), done) },
      final: done => { this.opened.then(() => this.send(CLOSE, Buffer.from([INPUT]))).then(() => done(), () => done()) },
    })

    socket.on('message', data => this.received(data as Buffer))
    socket.on('pong', () => { this.answered = true })
    socket.on('error', err => this.end(null, null, this.wasOpen ? new LineLost(`The connection to the command was lost: ${err.message}`) : err))
    socket.on('close', (code?: number) => {
      const said = 'The connection to the command was lost'
      this.end(null, null, this.wasOpen && !this.wasCut ? new LineLost(`${said}: ${this.why}${code ? ` (${code})` : ''}`) : new Error(said))
    })
    this.pinging = setInterval(() => {
      if (socket.readyState !== socket.OPEN || this.full.size) return
      if (!this.answered) {
        this.why = `no answer within ${PING_MS / 1000} seconds`
        return void socket.terminate()
      }
      this.answered = false
      socket.ping()
    }, PING_MS)
    this.pinging.unref()

    const abort = () => {
      const reason: unknown = signal!.reason
      this.end(null, 'SIGTERM', Object.assign(new Error('The operation was aborted', { cause: reason }), { name: 'AbortError', code: 'ABORT_ERR' }))
    }
    if (signal?.aborted) queueMicrotask(abort)
    else if (signal) {
      signal.addEventListener('abort', abort, { once: true })
      this.once('exit', () => signal.removeEventListener('abort', abort))
    }
  }

  /** Lets go of the command, as killing `docker exec` does. */
  kill(signal: NodeJS.Signals | number = 'SIGTERM'): boolean {
    if (this.done) return false
    this.killed = true
    this.end(null, typeof signal === 'string' ? signal : 'SIGTERM')
    return true
  }

  /** Ends one that doesn't answer now, rather than at its next ping. */
  check(): Promise<void> {
    const { socket } = this
    if (this.done || socket.readyState !== socket.OPEN || this.full.size) return Promise.resolve()
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.why = `no answer within ${CHECK_MS / 1000} seconds`
        socket.terminate()
      }, CHECK_MS)
      const settle = () => { clearTimeout(timer); resolve() }
      socket.once('pong', settle)
      socket.once('close', settle)
      socket.ping()
    })
  }

  /** Its container is gone, which a connection to a machine that does not answer never says. */
  cut(): void {
    this.wasCut = true
    this.socket.terminate()
  }

  private send(channel: number, bytes: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket.send(Buffer.concat([Buffer.from([channel]), bytes]), err => (err ? reject(err) : resolve()))
    })
  }

  private received(message: Buffer): void {
    if (this.done || !message.length) return
    const channel = message[0]
    const bytes = message.subarray(1)
    if (channel === OUTPUT || channel === ERRORS) {
      const stream = channel === OUTPUT ? this.stdout : this.stderr
      if (bytes.length && !stream.push(bytes)) {
        this.full.add(stream)
        this.socket.pause()
      }
      return
    }
    if (channel !== ENDED) return
    let status: Status
    try { status = JSON.parse(bytes.toString('utf8')) as Status } catch { status = {} }
    const code = exitCodeOf(status)
    this.end(code, null, code === null ? new Error(status.message ?? 'The cluster did not say how the command ended') : undefined)
  }

  private end(code: number | null, signal: NodeJS.Signals | null, problem?: Error): void {
    if (this.done) return
    this.done = true
    clearInterval(this.pinging)
    this.exitCode = code
    this.signalCode = signal
    this.socket.on('error', () => {})
    if (this.socket.readyState === this.socket.OPEN) this.socket.close()
    else this.socket.terminate()
    if (this.socket.isPaused) this.socket.resume()
    this.stdin.destroy()
    this.stdout.push(null)
    this.stderr.push(null)
    if (problem) this.emit('error', problem)
    this.emit('exit', code, signal)
    let left = 2
    for (const stream of [this.stdout, this.stderr]) {
      stream.once('close', () => { if (!--left) this.emit('close', code, signal) })
      // One nobody reads would never close. A child process of Node's does the same.
      if (stream.readableFlowing === null) stream.resume()
    }
  }
}

/** Starts a command in a pod's container. */
export function openInPod(api: ClusterApi, at: { namespace: string; pod: string; container: string }, command: readonly string[], first?: Buffer, signal?: AbortSignal): ChildProcess & Pick<PodProcess, 'cut' | 'check'> {
  const socket = api.socket(execPath(at.namespace, at.pod, at.container, command, true))
  // Only what a caller uses of a child process is there: its streams, `kill`, how it ended, and its events.
  return new PodProcess(socket, first, signal) as unknown as ChildProcess & Pick<PodProcess, 'cut' | 'check'>
}
