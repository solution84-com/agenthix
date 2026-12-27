/// <reference lib="dom" />
/**
 * What the page artefact's browser tests share: Playwright found in hq's `node_modules`, a canary that records every
 * connection and packet, and hq's relay serving one artefact's pages from a conversation store on disk, framed by a
 * stand-in for hq's viewer exactly as the viewer frames the wrapper.
 *
 * The stand-in records every message that reaches hq's window, with its origin and whether it came from the wrapper's
 * own window, and `__accepted` holds the picks the viewer would take: only from the wrapper's window, only from the
 * files origin (`PageFrame`'s check). `__pick(on)` tells the wrapper, as the viewer does, whether ＋ Add is picking.
 */
import { createServer, type Server } from 'node:http'
import { createSocket, type Socket } from 'node:dgram'
import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { createRequire } from 'node:module'
import path from 'node:path'
import { ARTEFACT_PAGE_LINK_MESSAGE, ARTEFACT_PAGE_PICK_MESSAGE, ARTEFACT_PAGE_PICKING_MESSAGE, ARTEFACT_WRAPPER_FRAME_SANDBOX } from '@agenthix/core'
import { openConversationStore } from '../conversations/conversationStore'
import { startRelay, type Harness } from '../test/harness'
import { makeConversationsOnDisk, RELAY_SECRET, type ConversationsOnDisk, type Item } from '../test/conversationsOnDisk'

export type Frame = { url(): string; evaluate<T>(fn: () => T): Promise<T>; click(selector: string): Promise<void> }
export type Mouse = { move(x: number, y: number, o?: { steps?: number }): Promise<void>; down(): Promise<void>; up(): Promise<void> }
export type Page = {
  on(event: string, fn: (v: { text(): string } & Error) => void): void
  goto(url: string): Promise<unknown>
  frames(): Frame[]
  waitForTimeout(ms: number): Promise<void>
  close(): Promise<void>
  evaluate<T, A = undefined>(fn: (arg: A) => T, arg?: A): Promise<T>
  mouse: Mouse
}
export type Browser = { newPage(): Promise<Page>; close(): Promise<void> }
export type BrowserType = { launch(opts: { headless: boolean }): Promise<Browser>; executablePath(): string }
export type BrowserName = 'chromium' | 'firefox' | 'webkit'

const requireFrom = createRequire(path.resolve(__dirname, '../../../hq/package.json'))
function playwright(from: string): Partial<Record<BrowserName, BrowserType>> {
  try {
    return requireFrom(from)
  } catch {
    return {}
  }
}
const isInstalled = (type: BrowserType | undefined): type is BrowserType => {
  try {
    return !!type && existsSync(type.executablePath())
  } catch {
    return false
  }
}

/**
 * Each browser, with whether it is installed here (one that is not is skipped, by name). PAGE_TESTS_PLAYWRIGHT: the folder
 * of another version of playwright-core, for the browsers hq's version has not installed.
 */
export function browsers(): { name: BrowserName; type: BrowserType | undefined; installed: boolean }[] {
  const versions = ['playwright-core', process.env.PAGE_TESTS_PLAYWRIGHT].flatMap(from => from ? [playwright(from)] : [])
  return (['chromium', 'firefox', 'webkit'] as const).map(name => {
    const type = versions.map(pw => pw[name]).find(isInstalled)
    return { name, type, installed: !!type }
  })
}

export const listen = (server: Server) => new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)))

/** Every connection and packet that reaches it, of any kind. */
export function canary() {
  const seen: string[] = []
  const tcp = createServer((req, res) => { seen.push(`http ${req.method} ${req.url}`); res.end('canary') })
  tcp.on('connection', () => seen.push('tcp connection'))
  tcp.on('upgrade', req => seen.push(`upgrade ${req.url}`))
  let udp: Socket
  return {
    seen,
    async start() {
      const port = await listen(tcp)
      udp = createSocket('udp4')
      udp.on('message', () => seen.push('udp packet'))
      await new Promise<void>(resolve => udp.bind(port, '127.0.0.1', () => resolve()))
      return port
    },
    stop: async () => { await new Promise(r => tcp.close(r)); udp.close() },
  }
}

/** hq's page: frames the wrapper as hq's viewer does, and records what reaches it. */
function viewerStandIn(src: string): string {
  return `<!doctype html><iframe id="w" sandbox="${ARTEFACT_WRAPPER_FRAME_SANDBOX}" src="${src.replace(/"/g, '')}"></iframe>
    <script>
      const w = document.getElementById('w')
      const files = new URL(w.src).origin
      window.__links = []; window.__messages = []; window.__accepted = []
      addEventListener('message', e => {
        const fromWrapper = e.source === w.contentWindow
        window.__messages.push({ data: e.data, origin: e.origin, fromWrapper })
        if (e.data && e.data.type === '${ARTEFACT_PAGE_LINK_MESSAGE}') window.__links.push(e.data.href)
        if (fromWrapper && e.origin === files && e.data && e.data.type === '${ARTEFACT_PAGE_PICK_MESSAGE}') window.__accepted.push(e.data)
      })
      window.__pick = on => w.contentWindow.postMessage({ type: '${ARTEFACT_PAGE_PICKING_MESSAGE}', picking: on }, files)
    </script>`
}

export type Served = {
  relay: Harness
  /** What the relay was asked, by path's end and `Origin`, for a failure to say. */
  relayLog: string[]
  open(browser: Browser, entry: string): Promise<{ page: Page; frame: () => Frame | undefined; why: () => string }>
  /** hq's page framing `src` (any address) directly, as `open` frames the wrapper. */
  hqPage(src: string): string
  /** The path of a ticket for another publish's folder, `/t/<ticket>`, as hq hands it to an open page. */
  folder(publish: string): Promise<string>
  /** A file of the artefact at its own address, with no wrapper above it (for a control). */
  direct(entry: string): Promise<string>
  close(): Promise<void>
}

/** hq's relay serving one artefact made of `files`, and hq's page that frames it; `later`: its later publishes, by name. */
export async function servePages(files: Record<string, string | Buffer>, later: Record<string, Record<string, string | Buffer>> = {}): Promise<Served> {
  const item: Item = { conversation: 'c1', kind: 'artefact', item: 'a1' }
  const hq: Server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end(viewerStandIn(decodeURIComponent((req.url ?? '').replace(/^\/\?src=/, ''))))
  })
  const hqPort = await listen(hq)
  const disk: ConversationsOnDisk = makeConversationsOnDisk()
  for (const [name, body] of Object.entries(files)) await disk.put(item, name, body)
  for (const [publish, its] of Object.entries(later)) for (const [name, body] of Object.entries(its)) await disk.put({ ...item, item: publish }, name, body)
  const opened = openConversationStore(disk.root)
  if (!opened.ok) throw new Error(opened.problem)
  const relay = await startRelay({ conversations: opened.store, secret: RELAY_SECRET, filesHost: '127.0.0.1', appOrigin: `http://localhost:${hqPort}` })
  const relayLog: string[] = []
  relay.server.on('request', req => relayLog.push(`${req.method} …${(req.url ?? '').slice(-24)} origin=${req.headers.origin ?? '-'} mode=${req.headers['sec-fetch-mode'] ?? '-'}`))
  const hqPage = (src: string) => `http://localhost:${hqPort}/?src=${encodeURIComponent(src)}`
  const ticket = async (entry?: string) => {
    const signed = await relay.signer.sign(await disk.claims(item, undefined))
    return entry ? `http://127.0.0.1:${relay.port}/t/${signed}/${entry}` : `http://127.0.0.1:${relay.port}/t/${signed}`
  }

  return {
    relay,
    relayLog,
    hqPage: src => hqPage(src),
    direct: entry => ticket(entry),
    folder: async publish => `/t/${await relay.signer.sign(await disk.claims({ ...item, item: publish }, undefined))}`,
    async open(browser, entry) {
      const wrapper = `${await ticket()}#entry=${entry}`
      const page = await browser.newPage()
      const said: string[] = []
      page.on('console', m => said.push(`console: ${m.text()}`))
      page.on('pageerror', e => said.push(`error: ${String(e)}`))
      relayLog.length = 0
      await page.goto(hqPage(wrapper))
      await page.waitForTimeout(1500)
      const why = () => [`frames: ${page.frames().map(f => f.url()).join(' | ')}`, `relay: ${relayLog.join(' | ')}`, ...said].join('\n')
      return { page, frame: () => page.frames().find(f => f.url().includes(`/${entry}`)), why }
    },
    async close() {
      await relay.close()
      await new Promise(r => hq.close(r))
      disk.remove()
    },
  }
}
