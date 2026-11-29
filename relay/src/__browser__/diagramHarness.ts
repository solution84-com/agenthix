/// <reference lib="dom" />
/**
 * What the diagram viewer's browser test shares: the viewer built for real (`scripts/buildDiagramViewer.mjs`, the
 * build's own step) into a temporary folder, hq's relay serving it and one artefact's diagram files from a conversation
 * store on disk, and a stand-in for hq's page that frames the viewer exactly as `DiagramFrame` does.
 *
 * The stand-in records every message that reaches hq's window with its origin and whether it came from the viewer's
 * own window; `__accepted` holds what hq's page would take (only from the viewer's window, only from the files
 * origin), and `__pick(on)` tells the viewer whether ＋ Add is picking.
 */
import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ARTEFACT_PAGE_PICKING_MESSAGE, ARTEFACT_WRAPPER_FRAME_SANDBOX, DIAGRAM_VIEWER_PATH } from '@agenthix/core'
import { openConversationStore } from '../conversations/conversationStore'
import { startRelay, type Harness } from '../test/harness'
import { makeConversationsOnDisk, RELAY_SECRET, type ConversationsOnDisk, type Item } from '../test/conversationsOnDisk'
import { loadViewerAssets } from '../viewer/viewerAssets'
import { listen, type Browser, type Page } from './pageHarness'

export type DrawFrame = { url(): string; evaluate<T, A = undefined>(fn: (arg: A) => T, arg?: A): Promise<T> }

export type Message = { data: { source?: string; type?: string; report?: { state: string; reason?: string }; part?: unknown }; origin: string; fromViewer: boolean }

function hqStandIn(src: string): string {
  return `<!doctype html><iframe id="v" style="width:900px;height:700px" sandbox="${ARTEFACT_WRAPPER_FRAME_SANDBOX}" referrerpolicy="no-referrer" src="${src.replace(/"/g, '')}"></iframe>
    <script>
      const v = document.getElementById('v')
      const files = new URL(v.src).origin
      window.__messages = []; window.__accepted = []
      addEventListener('message', e => {
        const fromViewer = e.source === v.contentWindow
        window.__messages.push({ data: e.data, origin: e.origin, fromViewer })
        if (fromViewer && e.origin === files) window.__accepted.push(e.data)
      })
      window.__pick = on => v.contentWindow.postMessage({ type: '${ARTEFACT_PAGE_PICKING_MESSAGE}', picking: on }, files)
    </script>`
}

export type Opened = {
  page: Page
  /** The drawing's frame, once it is there. */
  drawing: () => DrawFrame | undefined
  messages: () => Promise<Message[]>
  accepted: () => Promise<Message['data'][]>
  /** The viewer's report to hq, once it came (or null after the wait). */
  report: () => Promise<{ state: string; reason?: string } | null>
  why: () => string
}

export type DiagramServed = {
  relay: Harness
  relayLog: string[]
  open(browser: Browser, file: string, o?: { one?: boolean }): Promise<Opened>
  close(): Promise<void>
}

export async function serveDiagrams(files: Record<string, string>): Promise<DiagramServed> {
  const built = mkdtempSync(path.join(tmpdir(), 'relay-diagram-build-'))
  // A plain .mjs of the build's: loaded by its path so the server's typecheck does not follow it.
  const script = path.resolve(__dirname, '../../scripts/buildDiagramViewer.mjs')
  const { buildDiagramViewer } = await import(script) as { buildDiagramViewer(out: string, o?: { logLevel?: string }): Promise<string> }
  await buildDiagramViewer(built, { logLevel: 'warning' })
  const diagram = loadViewerAssets(built)
  if (!diagram) throw new Error('the diagram viewer did not build')

  const item: Item = { conversation: 'c1', kind: 'artefact', item: 'a1' }
  const hq: Server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end(hqStandIn(decodeURIComponent((req.url ?? '').replace(/^\/\?src=/, ''))))
  })
  const hqPort = await listen(hq)
  const disk: ConversationsOnDisk = makeConversationsOnDisk()
  for (const [name, body] of Object.entries(files)) await disk.put(item, name, body)
  const opened = openConversationStore(disk.root)
  if (!opened.ok) throw new Error(opened.problem)
  const relay = await startRelay({ conversations: opened.store, secret: RELAY_SECRET, filesHost: '127.0.0.1', appOrigin: `http://localhost:${hqPort}`, diagram })
  const relayLog: string[] = []
  relay.server.on('request', req => relayLog.push(`${req.method} …${(req.url ?? '').slice(-28)}`))
  const files0 = `http://127.0.0.1:${relay.port}`

  return {
    relay,
    relayLog,
    async open(browser, file, o = {}) {
      // A file inside the artefact's folder ticket, as hq opens a diagram of several files; `one`: a one-file ticket.
      const signed = await relay.signer.sign(await disk.claims(item, o.one ? file : undefined))
      const ticketPath = o.one ? `/t/${signed}` : `/t/${signed}/${file}`
      const src = `${files0}${DIAGRAM_VIEWER_PATH}#${new URLSearchParams({ link: ticketPath, theme: 'light' })}`
      const page = await browser.newPage()
      const said: string[] = []
      page.on('console', m => said.push(`console: ${m.text()}`))
      page.on('pageerror', e => said.push(`error: ${String(e)}`))
      relayLog.length = 0
      await page.goto(`http://localhost:${hqPort}/?src=${encodeURIComponent(src)}`)
      const messages = () => page.evaluate(() => (window as unknown as { __messages: Message[] }).__messages)
      const report = async () => {
        for (let i = 0; i < 100; i++) {
          const got = (await messages()).find(m => m.fromViewer && m.data?.source === 'diagram-viewer')
          if (got) return got.data.report ?? null
          await page.waitForTimeout(100)
        }
        return null
      }
      return {
        page,
        drawing: () => page.frames().find(f => f.url().endsWith('/viewer/diagram/draw')) as DrawFrame | undefined,
        messages,
        accepted: () => page.evaluate(() => (window as unknown as { __accepted: Message['data'][] }).__accepted),
        report,
        why: () => [`frames: ${page.frames().map(f => f.url().slice(0, 80)).join(' | ')}`, `relay: ${relayLog.join(' | ')}`, ...said].join('\n'),
      }
    },
    async close() {
      await relay.close()
      await new Promise(r => hq.close(r))
      disk.remove()
      rmSync(built, { recursive: true, force: true })
    },
  }
}
