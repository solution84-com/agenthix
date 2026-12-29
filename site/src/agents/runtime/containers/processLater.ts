/**
 * A child process given now that starts once what it needs is ready. It says `spawn` when it has started, and `error`
 * when that failed. Ended before then, it never starts.
 */
import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

class LaterProcess extends EventEmitter {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null
  killed = false
  private child: ChildProcess | null = null
  private done = false

  constructor(prepare: () => Promise<unknown>, open: () => ChildProcess) {
    super()
    prepare().then(() => { if (!this.done) this.begin(open()) }).catch((err: unknown) => {
      this.failed(err instanceof Error ? err : new Error(String(err)))
    })
  }

  get pid(): number | undefined { return this.child?.pid }

  kill(signal: NodeJS.Signals | number = 'SIGTERM'): boolean {
    if (this.done) return false
    this.killed = true
    if (this.child) return this.child.kill(signal)
    this.end(null, typeof signal === 'string' ? signal : 'SIGTERM')
    return true
  }

  private begin(child: ChildProcess): void {
    this.child = child
    child.on('spawn', () => this.emit('spawn'))
    child.on('error', err => this.failed(err))
    child.on('exit', (code, signal) => this.end(code, signal))
    child.stdin!.on('error', err => this.stdin.destroy(err))
    this.stdin.pipe(child.stdin!)
    child.stdout!.pipe(this.stdout)
    child.stderr!.pipe(this.stderr)
  }

  private failed(err: Error): void {
    if (!this.child?.pid) this.end(null, null, err)
    else this.emit('error', err)
  }

  private end(code: number | null, signal: NodeJS.Signals | null, problem?: Error): void {
    if (this.done) return
    this.done = true
    this.exitCode = code
    this.signalCode = signal
    let open = 2
    for (const stream of [this.stdout, this.stderr]) {
      stream.once('close', () => { if (!--open) this.emit('close', code, signal) })
      // What the process wrote before it ended is still on its way; one that never started wrote nothing.
      if (!this.child?.pid) stream.end()
    }
    // Out of the promise above, so that an `error` nobody listens for is thrown, as a child process's is.
    process.nextTick(() => {
      if (problem) this.emit('error', problem)
      else this.emit('exit', code, signal)
      // A stream nobody reads would never close.
      for (const stream of [this.stdout, this.stderr]) if (stream.readableFlowing === null) stream.resume()
    })
  }
}

export function processLater(prepare: () => Promise<unknown>, open: () => ChildProcess): ChildProcess {
  // Only what a caller uses of a child process is there: its streams, `kill`, how it ended, and its events.
  return new LaterProcess(prepare, open) as unknown as ChildProcess
}
