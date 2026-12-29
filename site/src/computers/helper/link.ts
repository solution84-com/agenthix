/**
 * The line to the helper on the Mac this Site's Docker is on. The helper calls, since nothing here can reach the Mac:
 * TLS with the one certificate it was given, and before anything else is read its proof, HMAC over that session's own
 * exported key. A line is then for the Site's asks (`A`), or one of a Computer's to the Site's door (`D`).
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import readline from 'node:readline'
import type { AddressInfo, Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import tls from 'node:tls'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('Computers')
const LABEL = 'EXPORTER-agenthix-computers'
const PROOF = 32
const PROVE_WITHIN_MS = 5_000
const NOT_PROVED_AT_ONCE = 8
const BEAT_MS = 10_000
/** A start copies a disk, and an end waits for the machine to stop. */
const ANSWER_WITHIN_MS = 45_000

type Asked = { resolve: (is: unknown) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }

export class HelperAway extends Error {
  constructor() { super('The helper on this Mac is not connected, so its Computers cannot be asked about.') }
}

export class HelperLink {
  private readonly server: tls.Server
  private line: tls.TLSSocket | null = null
  private readonly asked = new Map<number, Asked>()
  /** Not proved yet, each with what takes it out. */
  private readonly waiting = new Map<Socket, () => void>()
  private last = 0

  constructor(private readonly o: { cert: Buffer; key: Buffer; secret: Buffer; door: (line: Duplex) => void }) {
    this.server = tls.createServer({ cert: o.cert, key: o.key, minVersion: 'TLSv1.3' }, socket => this.arrived(socket))
    this.server.on('connection', (raw) => {
      if (this.waiting.size >= NOT_PROVED_AT_ONCE) return void raw.destroy()
      const timer = setTimeout(() => raw.destroy(), PROVE_WITHIN_MS)
      const proved = () => { clearTimeout(timer); this.waiting.delete(raw) }
      this.waiting.set(raw, proved)
      raw.once('close', proved)
    })
    this.server.on('tlsClientError', (_err, socket) => socket.destroy())
  }

  listen(port: number, host: string): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject).listen(port, host, () => resolve((this.server.address() as AddressInfo).port))
    })
  }

  stop(): void {
    this.server.close()
    for (const raw of this.waiting.keys()) raw.destroy()
    this.line?.destroy()
  }

  private arrived(socket: tls.TLSSocket): void {
    socket.on('error', () => socket.destroy())
    const first = () => {
      const said = socket.read(PROOF + 1) as Buffer | null
      if (!said) return
      socket.off('readable', first)
      const right = createHmac('sha256', this.o.secret).update(socket.exportKeyingMaterial(PROOF, LABEL, Buffer.alloc(0))).digest()
      const kind = String.fromCharCode(said[PROOF]!)
      if (said.length !== PROOF + 1 || !timingSafeEqual(said.subarray(0, PROOF), right) || !'AD'.includes(kind)) return void socket.destroy()
      for (const [raw, proved] of this.waiting) if (raw.remotePort === socket.remotePort && raw.remoteAddress === socket.remoteAddress) proved()
      socket.write('W')
      if (kind === 'D') this.o.door(socket)
      else this.follow(socket)
    }
    socket.on('readable', first)
  }

  private follow(socket: tls.TLSSocket): void {
    this.line?.destroy()
    this.line = socket
    logger.info('the helper on this Mac is connected')
    const beat = setInterval(() => { this.ask('here').catch(() => { if (this.line === socket) socket.destroy() }) }, BEAT_MS)
    readline.createInterface({ input: socket }).on('line', (text) => {
      let said: { n?: unknown; is?: unknown; no?: unknown } | null
      try { said = JSON.parse(text) as typeof said } catch { return void socket.destroy() }
      const { n, is, no } = said ?? {}
      const one = this.asked.get(n as number)
      if (!one) return
      this.asked.delete(n as number)
      clearTimeout(one.timer)
      if (no === undefined) one.resolve(is)
      else one.reject(new Error(`The helper on this Mac refused: ${String(no).slice(0, 300)}`))
    }).on('error', () => socket.destroy())
    socket.once('close', () => {
      clearInterval(beat)
      if (this.line !== socket) return
      this.line = null
      logger.warn('the helper on this Mac is not connected any more')
      for (const one of this.asked.values()) { clearTimeout(one.timer); one.reject(new HelperAway()) }
      this.asked.clear()
    })
  }

  ask(what: string, of: object = {}): Promise<unknown> {
    const line = this.line
    if (!line) return Promise.reject(new HelperAway())
    const n = ++this.last
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.asked.delete(n); reject(new HelperAway()) }, ANSWER_WITHIN_MS)
      this.asked.set(n, { resolve, reject, timer })
      line.write(`${JSON.stringify({ n, ask: what, ...of })}\n`)
    })
  }
}
