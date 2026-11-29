/// <reference lib="dom" />
/**
 * Comments mode in the PDF viewer (core's `pdfViewer.ts`), in a real browser: the viewer built as the build builds it,
 * served by hq's relay with a two-page PDF from a conversation store on disk, framed by a stand-in for hq's page as
 * `PdfFrame` frames it. While told ＋ Add is picking, a drag over page 2 is proposed as an area of page 2, and a press as
 * the whole page; not picking, nothing is proposed. Told a pin's area, it reports where it is drawn, again after a
 * scroll. Every message reaches hq's window from the viewer's own window on the files origin.
 *
 * Builds the relay first (`npm run build`, which writes `dist/`). Run:
 * cd relay && heavy --light npx vitest run --config vitest.browser.config.ts src/__browser__/pdfComments.browser.ts
 */
import { execFileSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pdfViewerPickingMessage, pdfViewerPinsMessage } from '@agenthix/core'
import { openConversationStore } from '../conversations/conversationStore'
import { startRelay } from '../test/harness'
import { makeConversationsOnDisk, RELAY_SECRET, type ConversationsOnDisk, type Item } from '../test/conversationsOnDisk'
import { loadViewerAssets } from '../viewer/viewerAssets'
import { browsers, listen, type Browser, type BrowserType, type Page } from './pageHarness'

type ViewerFrame = { url(): string; evaluate<T, A = undefined>(fn: (arg: A) => T, arg?: A): Promise<T> }
type Seen = { data: { source?: string; pick?: { kind: string; area: number[]; page: number }; places?: { key: number; rect: number[] }[]; report?: { state: string } }; origin: string; fromViewer: boolean }

/** A plain PDF of `pages` empty pages, 612 × 792 points, its cross-reference table counted. */
function twoPagePdf(pages = 2): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i} 0 R`).join(' ')}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>'),
  ]
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

function hqStandIn(src: string): string {
  return `<!doctype html><body style="margin:0"><iframe id="v" style="width:800px;height:600px;border:0" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer" src="${src.replace(/"/g, '')}"></iframe>
    <script>
      const v = document.getElementById('v')
      const files = new URL(v.src).origin
      window.__messages = []
      addEventListener('message', e => window.__messages.push({ data: e.data, origin: e.origin, fromViewer: e.source === v.contentWindow && e.origin === files }))
      window.__tell = m => v.contentWindow.postMessage(m, files)
    </script></body>`
}

const item: Item = { conversation: 'c1', kind: 'artefact', item: 'a1' }
let hq: Server
let hqPort = 0
let disk: ConversationsOnDisk
let relay: Awaited<ReturnType<typeof startRelay>>

beforeAll(async () => {
  const root = path.resolve(__dirname, '../..')
  execFileSync('node', ['scripts/build.mjs'], { cwd: root, stdio: 'ignore' })
  const viewer = loadViewerAssets(path.join(root, 'dist/viewer/pdf'))
  if (!viewer) throw new Error('the PDF viewer did not build')
  hq = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end(hqStandIn(decodeURIComponent((req.url ?? '').replace(/^\/\?src=/, ''))))
  })
  hqPort = await listen(hq)
  disk = makeConversationsOnDisk()
  await disk.put(item, 'q3.pdf', twoPagePdf())
  const opened = openConversationStore(disk.root)
  if (!opened.ok) throw new Error(opened.problem)
  relay = await startRelay({ conversations: opened.store, secret: RELAY_SECRET, filesHost: '127.0.0.1', appOrigin: `http://localhost:${hqPort}`, viewer })
}, 180_000)

afterAll(async () => {
  await relay?.close()
  await new Promise(r => hq?.close(r))
  disk?.remove()
})

async function open(browser: Browser) {
  const signed = await relay.signer.sign(await disk.claims(item, 'q3.pdf'))
  const src = `http://127.0.0.1:${relay.port}/viewer/pdf#${new URLSearchParams({ link: `/t/${signed}`, theme: 'light' })}`
  const page = await browser.newPage()
  const said: string[] = []
  page.on('console', m => said.push(`console: ${m.text()}`))
  await page.goto(`http://localhost:${hqPort}/?src=${encodeURIComponent(src)}`)
  const messages = () => page.evaluate(() => (window as unknown as { __messages: Seen[] }).__messages)
  for (let i = 0; i < 100; i++) {
    if ((await messages()).some(m => m.data?.report?.state === 'ready')) break
    await page.waitForTimeout(100)
  }
  const viewer = page.frames().find(f => f.url().includes('/viewer/pdf')) as ViewerFrame | undefined
  return { page, messages, viewer, why: () => said.join('\n') }
}
const tell = (page: Page, m: unknown) => page.evaluate((x: unknown) => (window as unknown as { __tell(m: unknown): void }).__tell(x), m)

for (const { name, type, installed } of browsers()) {
  const suite = installed ? describe : describe.skip
  suite(`Comments mode in the PDF viewer in ${name}${installed ? '' : ' (not installed here: skipped)'}`, () => {
    let browser: Browser
    beforeAll(async () => { browser = await (type as BrowserType).launch({ headless: true }) }, 60_000)
    afterAll(async () => { await browser?.close() })

    it('proposes an area of the page dragged over only while picking, and a press as the whole page', async () => {
      const { page, messages, viewer, why } = await open(browser)
      expect((await messages()).some(m => m.data?.report?.state === 'ready'), why()).toBe(true)
      // Page 2's box, in hq's page (the frame sits at its top left).
      const box = await viewer!.evaluate(() => {
        const r = document.querySelector('.page[data-index="1"]')!.getBoundingClientRect()
        return { x: r.left, y: r.top, w: r.width, h: r.height }
      })
      await viewer!.evaluate((y: number) => { document.querySelector('.pages')!.scrollTop = y }, box.y - 100)
      const at = await viewer!.evaluate(() => {
        const r = document.querySelector('.page[data-index="1"]')!.getBoundingClientRect()
        return { x: r.left, y: r.top, w: r.width, h: r.height }
      })
      const drag = async () => {
        await page.mouse.move(at.x + at.w * 0.25, at.y + at.h * 0.1)
        await page.mouse.down()
        await page.mouse.move(at.x + at.w * 0.75, at.y + at.h * 0.3, { steps: 5 })
        await page.mouse.up()
        await page.waitForTimeout(300)
      }
      await drag()
      expect((await messages()).filter(m => m.data?.pick), why()).toEqual([])

      await tell(page, pdfViewerPickingMessage(true))
      await page.waitForTimeout(200)
      await drag()
      await page.mouse.move(at.x + 20, at.y + 20)
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForTimeout(300)
      const picks = (await messages()).filter(m => m.data?.pick)
      expect(picks.every(m => m.fromViewer), why()).toBe(true)
      expect(picks.map(m => m.data.pick!.page)).toEqual([2, 2])
      const [l, t, w, h] = picks[0].data.pick!.area
      expect(Math.abs(l - 0.25)).toBeLessThan(0.02)
      expect(Math.abs(t - 0.1)).toBeLessThan(0.02)
      expect(Math.abs(w - 0.5)).toBeLessThan(0.02)
      expect(Math.abs(h - 0.2)).toBeLessThan(0.02)
      expect(picks[1].data.pick!.area).toEqual([0, 0, 1, 1])

      await tell(page, pdfViewerPickingMessage(false))
      await page.waitForTimeout(200)
      await drag()
      expect((await messages()).filter(m => m.data?.pick)).toHaveLength(2)
      await page.close()
    }, 90_000)

    it("reports where a pin's area is drawn, again after a scroll, and nothing without pins", async () => {
      const { page, messages, viewer, why } = await open(browser)
      // No pins yet: a scroll reports nothing.
      await viewer!.evaluate(() => { document.querySelector('.pages')!.scrollTop = 100 })
      await page.waitForTimeout(300)
      await viewer!.evaluate(() => { document.querySelector('.pages')!.scrollTop = 0 })
      await page.waitForTimeout(300)
      expect((await messages()).filter(m => m.data?.places), why()).toEqual([])
      await tell(page, pdfViewerPinsMessage([{ key: 0, page: 2, area: [0.5, 0.5, 0.25, 0.25] }], null))
      await page.waitForTimeout(800)
      const placed = async () => [...(await messages())].reverse().find(m => m.data?.places)
      const box = await viewer!.evaluate(() => {
        const r = document.querySelector('.page[data-index="1"]')!.getBoundingClientRect()
        return [r.left, r.top, r.width, r.height]
      })
      const first = await placed()
      expect(first?.fromViewer, why()).toBe(true)
      const rect = first!.data.places![0].rect
      expect(rect[0]).toBeCloseTo(box[0] + box[2] * 0.5, 0)
      expect(rect[1]).toBeCloseTo(box[1] + box[3] * 0.5, 0)
      const scrolled = await viewer!.evaluate(() => {
        const pages = document.querySelector('.pages')!
        pages.scrollTop = 200
        return pages.scrollTop
      })
      expect(scrolled).toBeGreaterThan(0)
      await page.waitForTimeout(400)
      const top = await viewer!.evaluate(() => document.querySelector('.page[data-index="1"]')!.getBoundingClientRect().top)
      const after = (await placed())!.data.places![0].rect[1]
      expect(after).toBeLessThan(rect[1])
      expect(after).toBeCloseTo(top + box[3] * 0.5, 0)

      // Told there are none: one empty report, then nothing more as it scrolls.
      await tell(page, pdfViewerPinsMessage([], null))
      await page.waitForTimeout(300)
      expect((await placed())!.data.places).toEqual([])
      const count = (await messages()).length
      await viewer!.evaluate(() => { document.querySelector('.pages')!.scrollTop = 400 })
      await page.waitForTimeout(400)
      expect((await messages()).length).toBe(count)
      await page.close()
    }, 90_000)
  })
}
