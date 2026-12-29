/**
 * The line a process for another machine of this Site keeps to the Site's own process (homes.ts): it calls, answers what
 * is its to answer, and reaches hq through it. It tells of itself, and of whether its machine's files answer, every two
 * seconds. Dialled again whenever it ends; what runs here goes on meanwhile.
 */
import { stat, statfs } from 'node:fs/promises'
import path from 'node:path'
import WebSocket from 'ws'
import { StreamMux, type LogLine, type SiteEventName, type SiteEvents } from '@agenthix/core'
import { ContentStream } from '../hq/content/contentStream'
import type { ContentHandler } from '../hq/content/contentMethods'
import type { ChannelMethod } from '../hq/channelMethods'
import { withRequestSwitches } from '../features/siteFeatures'
import { setHomes } from './homes'
import { frameOf, LINK_PATH, linkToken, linkVersion, MACHINE_HEADER, readFrame, streamFrameOf, VERSION_HEADER, type FromHome, type LinkState, type ToHome } from './linkFrames'

export const BEAT_MS = 2_000
const FILES_WITHIN_MS = 3_000
const AGAIN_MS = 1_000
const HEARD_WITHIN_MS = 30_000

export type HomeLineOptions = {
  /** `<address>:<port>` of the Site's own process. */
  address: string
  machine: string
  root: string
  methods: () => Readonly<Record<string, ChannelMethod>>
  streams: () => Readonly<Record<string, ContentHandler>>
  /** hq's line opened, or this one did while hq's is open. */
  onHqOpen: () => void
  beatMs?: number
}

export class HomeLine {
  private ws: WebSocket | null = null
  private hq: LinkState = 'disconnected'
  private stopped = false
  private ready = false
  private welcomed: ((siteId: string) => void) | null = null
  /** Since when it has waited for its files to answer. */
  private looking: number | null = null
  private readonly asked = new Map<number, { resolve: (result: unknown) => void; reject: (err: Error) => void }>()
  private nextId = 1

  constructor(private readonly options: HomeLineOptions) {}

  /** The site's id, once the Site's own process has taken this one: it has then moved its database to this version. */
  start(): Promise<string> {
    return new Promise(resolve => {
      this.welcomed = resolve
      this.dial()
    })
  }

  async filesAnswer(): Promise<void> {
    while (!this.stopped && (await this.look()) === null) await new Promise(resolve => setTimeout(resolve, AGAIN_MS))
  }

  /** From here on requests are answered; one that came before is refused. */
  open(): void {
    this.ready = true
    void this.beat()
    if (this.hq === 'connected') this.options.onHqOpen()
  }

  stop(): void {
    this.stopped = true
    this.ws?.close()
  }

  state(): LinkState { return this.ws?.readyState === WebSocket.OPEN ? this.hq : 'disconnected' }
  sendEvent(event: SiteEventName, data: SiteEvents[SiteEventName]): void { this.tell({ t: 'event', event, data }) }
  sendLog(line: LogLine): void { this.tell({ t: 'log', line }) }

  /** Asks the Site's own process. Never sent twice: one cut off may have been done. */
  ask(what: string, params: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== WebSocket.OPEN) return reject(new Error('The line to the Site is not open'))
      const id = this.nextId++
      this.asked.set(id, { resolve, reject })
      this.tell({ t: 'ask', id, what, params })
    })
  }

  private tell(message: FromHome): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(frameOf(message))
  }

  private dial(): void {
    const { address, machine } = this.options
    const ws = new WebSocket(`ws://${address}${LINK_PATH}`, {
      headers: { authorization: `Bearer ${linkToken(machine)}`, [MACHINE_HEADER]: machine, [VERSION_HEADER]: linkVersion() },
      handshakeTimeout: 5_000,
    })
    this.ws = ws
    const mux = new StreamMux('server', {
      sendText: text => { if (ws.readyState === WebSocket.OPEN) ws.send(streamFrameOf(text)) },
      sendBinary: bytes => new Promise((resolve, reject) => {
        if (ws.readyState !== WebSocket.OPEN) return reject(new Error('The line to the Site is not open'))
        ws.send(bytes, err => (err ? reject(err) : resolve()))
      }),
    })
    mux.onOpen = (id, method, params) => this.serve(mux, id, method, params)
    let beats: NodeJS.Timeout | undefined
    let heard = Date.now()
    ws.on('open', () => {
      heard = Date.now()
      const every = this.options.beatMs ?? BEAT_MS
      beats = setInterval(() => {
        // The other end answers each of these pings, so a machine that lost its way there is noticed here too.
        if (Date.now() - heard > HEARD_WITHIN_MS) return ws.terminate()
        ws.ping()
        void this.beat()
      }, every)
    })
    ws.on('pong', () => { heard = Date.now() })
    ws.on('message', (data, isBinary) => {
      heard = Date.now()
      if (isBinary) return mux.receiveBinary(data as Buffer)
      const frame = readFrame<ToHome>(data.toString())
      if (!frame) return
      if ('streams' in frame) mux.receiveText(frame.streams)
      else this.hear(frame.ours)
    })
    // Said once here, and not in the log, which goes over this line: the pod's own output keeps it.
    ws.on('error', err => { if (!this.stopped) console.error(`The line to the Site: ${err.message}`) })
    ws.on('close', () => {
      clearInterval(beats)
      mux.closeAll('disconnected', 'The line to the Site closed')
      for (const { reject } of this.asked.values()) reject(new Error('The line to the Site closed'))
      this.asked.clear()
      if (!this.stopped) setTimeout(() => this.dial(), AGAIN_MS)
    })
  }

  private hear(message: ToHome): void {
    switch (message.t) {
      case 'welcome':
        setHomes(message.homes)
        this.hq = message.hq
        this.welcomed?.(message.siteId)
        this.welcomed = null
        if (this.ready) {
          void this.beat()
          if (this.hq === 'connected') this.options.onHqOpen()
        }
        return
      case 'homes': return setHomes(message.homes)
      case 'hq':
        this.hq = message.state
        if (message.opened && this.ready) this.options.onHqOpen()
        return
      case 'request': return void this.answer(message)
      case 'told':
      case 'refused': {
        const waiting = this.asked.get(message.id)
        this.asked.delete(message.id)
        if (message.t === 'told') waiting?.resolve(message.result)
        else waiting?.reject(new Error(message.message))
      }
    }
  }

  private async answer({ id, method, params, features }: Extract<ToHome, { t: 'request' }>): Promise<void> {
    try {
      const methods = this.options.methods()
      if (!this.ready || !Object.hasOwn(methods, method)) throw new Error(this.ready ? `Unknown method: ${method}` : 'The machine that keeps these files is still starting')
      this.tell({ t: 'answer', id, result: await withRequestSwitches(features, () => methods[method]!(params)) ?? null })
    } catch (err) {
      this.tell({ t: 'failed', id, message: err instanceof Error ? err.message : 'Handler failed' })
    }
  }

  private serve(mux: StreamMux, id: number, method: string, params: unknown): void {
    const streams = this.options.streams()
    if (!this.ready || !Object.hasOwn(streams, method)) return mux.fail(id, 'unknown_method', this.ready ? `Unknown method: ${method}` : 'The machine that keeps these files is still starting')
    const { stream, events } = ContentStream.attach(mux, id)
    mux.accept(id, events)
    Promise.resolve().then(() => streams[method]!(stream, params)).catch(err => {
      mux.fail(id, 'handler_failed', err instanceof Error ? err.message : 'Handler failed')
      stream.destroy()
    })
  }

  /** Not ready to be given work until `open`, and not while its files don't answer. */
  private async beat(): Promise<void> {
    if (!this.ready) return this.tell({ t: 'beat', files: false, freeBytes: null })
    // One look at a time: those that wait for a machine that went away would hold every thread that reads files.
    if (this.looking !== null) {
      if (Date.now() - this.looking > FILES_WITHIN_MS) this.tell({ t: 'beat', files: false, freeBytes: null })
      return
    }
    this.looking = Date.now()
    const look = this.look().finally(() => { this.looking = null })
    const late = new Promise<null>(resolve => { setTimeout(resolve, FILES_WITHIN_MS, null).unref() })
    const free = await Promise.race([look, late])
    this.tell({ t: 'beat', files: free !== null, freeBytes: free })
  }

  private async look(): Promise<number | null> {
    try {
      // The machine's own folder, not the empty one it is mounted on: `run` is made when a machine is prepared.
      await stat(path.join(this.options.root, 'run'))
      const { bavail, bsize } = await statfs(this.options.root)
      return bavail * bsize
    } catch {
      return null
    }
  }
}
