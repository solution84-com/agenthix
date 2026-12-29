/**
 * The Site's own end of the lines to its processes for other machines (homes.ts): each calls in, is told where every
 * project is, and is given the requests that are its own. A line that is quiet, or whose machine's files don't answer,
 * is answered for at once, so a machine that went away never keeps anyone waiting.
 */
import http from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import {
  encodeFilesUnreached, FILES_CUT_OFF, FILES_UNREACHED, StreamMux, type MachineAway, type SiteEventName, type SiteEvents,
} from '@agenthix/core'
import { ContentStream, ContentStreamFailed } from '../hq/content/contentStream'
import { hqConnectionManager } from '../hq/hqConnection'
import { writeLogLine } from '../utils/logFile'
import { Logger } from '../utils/logger'
import { awayMachinesInUse, homesNow, type Homes } from './homes'
import { frameOf, isLinkToken, LINK_PATH, linkVersion, MACHINE_HEADER, readFrame, streamFrameOf, VERSION_HEADER, type FromHome, type LinkState, type ToHome } from './linkFrames'

const logger = new Logger('HomeLinks')

/** A process tells of itself every two seconds (homeLine.ts). */
export const QUIET_MS = 7_000
const LOOK_MS = 1_000
/** Longer than the processes take to start again with the Site, so an upgrade is not reported as machines lost. */
const AWAY_AFTER_MS = 30_000

/** What a person reads: never which machine, which is for the fleet admins' log. */
export class FilesNotReached extends Error {
  constructor(message: string = FILES_UNREACHED) { super(message) }
}
const cutOff = () => new FilesNotReached(FILES_CUT_OFF)

/** A failure's message as hq is sent it, which tells this one from the others. */
export function messageForHq(err: unknown): string {
  if (err instanceof FilesNotReached) return encodeFilesUnreached(err.message)
  return err instanceof Error ? err.message : 'Handler failed'
}

type Waiting = { resolve: (result: unknown) => void; reject: (err: Error) => void }
type Line = { ws: WebSocket; mux: StreamMux; waiting: Map<number, Waiting>; heard: number; files: boolean; /** Since when its files stopped answering. */ lost: number | null; freeBytes: number | null }

export type HomeLinksDeps = {
  siteId: string
  hqState?: () => LinkState
  sendEvent?: (event: string, data: unknown) => void
  quietMs?: number
  awayAfterMs?: number
  /** A machine is now counted as away, or answers again after it was or after a request was refused for it. */
  onAwayChanged?: () => void
  /** What a machine's process may ask of this one. */
  asks?: Readonly<Record<string, (params: unknown) => Promise<unknown>>>
}

export class HomeLinks {
  private readonly lines = new Map<string, Line>()
  private server: http.Server | null = null
  private looking: NodeJS.Timeout | null = null
  private told: LinkState = 'disconnected'
  private nextId = 1
  private readonly started = Date.now()
  private readonly answered = new Map<string, number>()
  private readonly refused = new Set<string>()
  private toldAway = new Set<string>()

  constructor(private readonly deps: HomeLinksDeps) {}

  private get hqState(): LinkState { return (this.deps.hqState ?? (() => hqConnectionManager.connectionState()))() }

  /** Gives the port it listens on. */
  async listen(port: number, host?: string): Promise<number> {
    const server = http.createServer((_req, res) => { res.writeHead(404).end() })
    const sockets = new WebSocketServer({ noServer: true })
    server.on('upgrade', (req, socket, head) => {
      const machine = String(req.headers[MACHINE_HEADER] ?? '')
      const refuse = (status: string) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`) }
      if (req.url !== LINK_PATH || !machine || !isLinkToken(machine, (req.headers.authorization ?? '').replace(/^Bearer /, ''))) return refuse('401 Unauthorized')
      if (req.headers[VERSION_HEADER] !== linkVersion()) return refuse('426 Upgrade Required')
      sockets.handleUpgrade(req, socket, head, ws => this.take(machine, ws))
    })
    await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(port, host, resolve) })
    this.server = server
    this.looking = setInterval(() => this.look(), Math.min(LOOK_MS, this.deps.quietMs ?? QUIET_MS))
    this.looking.unref()
    return (server.address() as { port: number }).port
  }

  stop(): void {
    if (this.looking) clearInterval(this.looking)
    for (const { ws } of this.lines.values()) ws.terminate()
    this.server?.close()
  }

  private take(machine: string, ws: WebSocket): void {
    // One process a machine: a second line is the same one's, dialled again before its first was seen to end.
    this.lines.get(machine)?.ws.terminate()
    const line: Line = { ws, waiting: new Map(), heard: Date.now(), files: false, lost: null, freeBytes: null, mux: new StreamMux('opener', {
      sendText: text => { if (ws.readyState === WebSocket.OPEN) ws.send(streamFrameOf(text)) },
      sendBinary: bytes => new Promise((resolve, reject) => {
        if (ws.readyState !== WebSocket.OPEN) return reject(new FilesNotReached())
        ws.send(bytes, err => (err ? reject(err) : resolve()))
      }),
    }) }
    ws.on('message', (data, isBinary) => {
      line.heard = Date.now()
      if (isBinary) return line.mux.receiveBinary(data as Buffer)
      const frame = readFrame<FromHome>(data.toString())
      if (!frame) return
      if ('streams' in frame) return line.mux.receiveText(frame.streams)
      this.hear(machine, line, frame.ours)
    })
    ws.on('ping', () => { line.heard = Date.now() })
    ws.on('error', () => {})
    ws.on('close', () => {
      if (this.lines.get(machine) === line) {
        this.lines.delete(machine)
        logger.warn(`The line to the process for ${machine} closed`)
      }
      for (const { reject } of line.waiting.values()) reject(cutOff())
      line.waiting.clear()
      line.mux.closeAll('disconnected', cutOff().message)
    })
    this.lines.set(machine, line)
    this.tell(line, { t: 'welcome', siteId: this.deps.siteId, homes: homesNow(), hq: this.hqState })
    logger.info(`The process for ${machine} is connected`)
  }

  private hear(machine: string, line: Line, message: FromHome): void {
    switch (message.t) {
      case 'beat':
        if (line.files !== message.files) logger[message.files ? 'info' : 'warn'](`The files on ${machine} ${message.files ? 'answer' : "don't answer"}`)
        if (message.files) line.lost = null
        else if (line.files) line.lost = Date.now()
        line.files = message.files
        line.freeBytes = message.freeBytes
        return
      case 'answer':
      case 'failed': {
        const waiting = line.waiting.get(message.id)
        line.waiting.delete(message.id)
        if (message.t === 'answer') waiting?.resolve(message.result)
        else waiting?.reject(new Error(message.message))
        return
      }
      case 'event': return (this.deps.sendEvent ?? ((event, data) => hqConnectionManager.sendEvent(event as SiteEventName, data as SiteEvents[SiteEventName])))(message.event, message.data)
      case 'log': return writeLogLine(message.line)
      case 'ask': return void this.tellAsked(line, message)
    }
  }

  private async tellAsked(line: Line, { id, what, params }: Extract<FromHome, { t: 'ask' }>): Promise<void> {
    const does = this.deps.asks?.[what]
    try {
      if (!does) throw new Error(`The Site does not know how to ${what}`)
      this.tell(line, { t: 'told', id, result: await does(params) })
    } catch (err) {
      this.tell(line, { t: 'refused', id, message: err instanceof Error ? err.message : 'It failed' })
    }
  }

  private look(): void {
    const quiet = Date.now() - (this.deps.quietMs ?? QUIET_MS)
    for (const [machine, { ws, heard, lost }] of this.lines) {
      if (heard >= quiet && (lost === null || lost >= quiet)) continue
      // Ending the line answers everyone who waits on it; the process calls again, and is given nothing until its files answer.
      logger.warn(`The ${heard < quiet ? 'process for' : 'files on'} ${machine} went quiet`)
      ws.terminate()
    }
    const state = this.hqState
    if (state !== this.told) this.tellHqState(state)
    this.lookForAway()
  }

  private lookForAway(): void {
    const ready = this.ready()
    for (const machine of ready.keys()) this.answered.set(machine, Date.now())
    const away = new Set(this.away().map(m => m.machine))
    const back = [...this.toldAway, ...this.refused].some(m => ready.has(m))
    const changed = back || [...away].some(m => !this.toldAway.has(m))
    for (const machine of ready.keys()) this.refused.delete(machine)
    this.toldAway = away
    if (changed) this.deps.onAwayChanged?.()
  }

  /** The machines that keep projects and have not answered for a while, for the Site's health report. */
  away(): MachineAway[] {
    const ready = this.ready()
    const homes = Object.entries(homesNow())
    return awayMachinesInUse().flatMap((machine) => {
      const last = this.answered.get(machine) ?? this.started
      if (ready.has(machine) || Date.now() - last < (this.deps.awayAfterMs ?? AWAY_AFTER_MS)) return []
      return [{ machine, since: new Date(last).toISOString(), projectIds: homes.filter(([, m]) => m === machine).map(([id]) => id) }]
    })
  }

  private tellHqState(state: LinkState, opened?: true): void {
    this.told = state
    for (const line of this.lines.values()) this.tell(line, { t: 'hq', state, ...(opened ? { opened } : {}) })
  }

  hqOpened(): void { this.tellHqState('connected', true) }

  private tell({ ws }: Line, message: ToHome): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(frameOf(message))
  }

  /** Before any request that depends on it: what is sent on one line arrives in its order. */
  tellHomes(homes: Homes): void {
    for (const line of this.lines.values()) this.tell(line, { t: 'homes', homes })
  }

  /** Those that call in, ready or not. */
  machines(): string[] { return [...this.lines.keys()] }

  /** The space free on each machine whose process and files answer now. */
  ready(): Map<string, number | null> {
    return new Map([...this.lines].filter(([, l]) => l.files && l.ws.readyState === WebSocket.OPEN).map(([machine, l]) => [machine, l.freeBytes]))
  }

  private lineTo(machine: string): Line {
    const line = this.lines.get(machine)
    if (!line?.files || line.ws.readyState !== WebSocket.OPEN) {
      this.refused.add(machine)
      throw new FilesNotReached()
    }
    return line
  }

  /** Never sent twice: one cut off may have been done. */
  request(machine: string, method: string, params: unknown, features: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const line = this.lineTo(machine)
      const id = this.nextId++
      line.waiting.set(id, { resolve, reject })
      this.tell(line, { t: 'request', id, method, params, features })
    })
  }

  /** A stream of the machine's process, for the Site's own work (moveSteps.ts). */
  open(machine: string, method: string, params: unknown): ContentStream {
    return ContentStream.open(this.lineTo(machine).mux, method, params)
  }

  /** Serves `stream` from the machine's process, both ways, and ends as a handler does (contentMethods.ts). */
  serve(machine: string, method: string, stream: ContentStream, params: unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      const far = ContentStream.open(this.lineTo(machine).mux, method, params)
      far.once('error', err => reject(err instanceof ContentStreamFailed && err.code === 'disconnected' ? cutOff() : err))
      stream.once('close', () => { far.destroy(); resolve() })
      // `pipe`, which leaves each end's other half open; `pipeline` would destroy it.
      stream.pipe(far)
      far.pipe(stream)
      stream.once('finish', resolve)
    })
  }
}

let links: HomeLinks | null = null
export const homeLinks = (): HomeLinks | null => links
export const setHomeLinks = (value: HomeLinks | null): void => { links = value }
