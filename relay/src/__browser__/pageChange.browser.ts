/// <reference lib="dom" />
/**
 * A page open while its data is published again (core's `pageChange.ts`), in a real browser: a page that redraws itself
 * keeps its place, and in every other case it is loaded again from the new address, so it never keeps old data by accident.
 * Only hq can say so, nothing the page is told or does comes out of it, and it can ask no other address for the files.
 *
 * Run as pageFrame.browser.ts says, with this file's name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ARTEFACT_PAGE_CHANGE_MESSAGE, pageChangeMessage } from '@agenthix/core'
import { browsers, canary, servePages, type Browser, type BrowserType, type Frame, type Page, type Served } from './pageHarness'

type Window9 = { __loaded: number; __events: { base: string; files: { path: string; url: string; text: string | null }[] }[]; __messages: { data: unknown; fromWrapper: boolean }[] }

/** A long page showing `data.json`, whose listener is `code`; `__loaded` is new each time the page loads. */
const page = (code: string) => `<!doctype html><html><body style="margin:0"><div style="height:3000px"><p id="n">?</p></div><script>
  window.__loaded = Math.random(); window.__events = []
  const show = text => { document.getElementById('n').textContent = JSON.parse(text).n }
  fetch('data.json').then(r => r.text()).then(show)
  ${code}
</script></body></html>`
const listen = (body: string) => `addEventListener('artefactchange', e => { window.__events.push(e.detail); ${body} })`
const REDRAWS = "e.preventDefault(); show(e.detail.files.find(f => f.path === 'data.json').text)"

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe])
const files = (n: number): Record<string, string | Buffer> => ({
  'redraws.html': page(listen(REDRAWS)),
  'silent.html': page(''),
  'declines.html': page(listen('')),
  'throws.html': page(listen("e.preventDefault(); throw new Error('no')")),
  'data.json': JSON.stringify({ n }),
  'more/two words.png': PNG,
})

let served: Served
const bird = canary()
let port = 0

beforeAll(async () => {
  port = await bird.start()
  served = await servePages(files(1), { a2: files(2), a3: files(3) })
})
afterAll(async () => {
  await served?.close()
  await bird.stop()
})

/** hq's viewer telling the wrapper, as it stands or as anyone else would try. */
const say = (p: Page, message: unknown) => p.evaluate((m: unknown) => {
  const w = document.getElementById('w') as HTMLIFrameElement
  w.contentWindow!.postMessage(m, new URL(w.src).origin)
}, message)
const state = (f: Frame | undefined) => f!.evaluate(() => {
  const w = window as unknown as Window9
  return { loaded: w.__loaded, n: document.getElementById('n')!.textContent, y: Math.round(window.scrollY), events: w.__events, at: location.pathname }
})

for (const { name, type, installed } of browsers()) {
  const suite = installed ? describe : describe.skip
  suite(`a page whose data changed, in ${name}${installed ? '' : ' (not installed here: skipped)'}`, () => {
    let browser: Browser
    beforeAll(async () => { browser = await (type as BrowserType).launch({ headless: true }) }, 60_000)
    afterAll(async () => { await browser?.close() })

    /** Opens it, scrolls, and hands it the second publish; what it was and what it is. */
    const handed = async (entry: string, paths: string[], after?: (p: Page) => Promise<unknown>) => {
      bird.seen.length = 0
      const { page: p, frame, why } = await served.open(browser, entry)
      await frame()!.evaluate(() => window.scrollTo(0, 700))
      const was = await state(frame())
      expect([was.n, was.y], why()).toEqual(['1', 700])
      const at = await served.folder('a2')
      await say(p, pageChangeMessage(at, paths))
      await after?.(p)
      await p.waitForTimeout(1200)
      return { p, frame, why, was, now: await state(frame()), at }
    }

    it('redraws in place: the same page, where it was, with the new data', async () => {
      const { p, frame, was, now, at, why } = await handed('redraws.html', ['data.json', 'more/two words.png'])
      expect([now.n, now.y, now.loaded], why()).toEqual(['2', 700, was.loaded])
      expect(now.events).toHaveLength(1)
      const base = `http://127.0.0.1:${served.relay.port}${at}/`
      expect(now.events[0]).toEqual({ base, files: [
        { path: 'data.json', url: `${base}data.json`, text: '{"n":2}' },
        { path: 'more/two words.png', url: `${base}more/two%20words.png`, text: null },
      ] })
      // Told the same again, as the wrapper does when a page loads: nothing more. Then the next one.
      await say(p, pageChangeMessage(at, ['data.json']))
      await say(p, pageChangeMessage(await served.folder('a3'), ['data.json']))
      await p.waitForTimeout(1000)
      const third = await state(frame())
      expect([third.n, third.y, third.loaded, third.events.length], why()).toEqual(['3', 700, was.loaded, 2])
      await p.close()
    }, 60_000)

    for (const entry of ['silent.html', 'declines.html', 'throws.html']) {
      it(`loads again from the new address when the page does not redraw (${entry})`, async () => {
        const { p, was, now, at, why } = await handed(entry, ['data.json'])
        expect([now.n, now.at], why()).toEqual(['2', `${at}/${entry}`])
        expect(now.loaded).not.toBe(was.loaded)
        await p.close()
      }, 60_000)
    }

    it('loads again when a file cannot be fetched, and says nothing to the page', async () => {
      const { p, was, now, at, why } = await handed('redraws.html', ['data.json', 'gone.json'])
      expect([now.n, now.at, now.events.length], why()).toEqual(['2', `${at}/redraws.html`, 0])
      expect(now.loaded).not.toBe(was.loaded)
      await p.close()
    }, 60_000)

    it('ends on the last of two publishes close together', async () => {
      const last = await served.folder('a3')
      const { p, now, why } = await handed('silent.html', ['data.json'], q => say(q, pageChangeMessage(last, ['data.json'])))
      expect([now.n, now.at], why()).toEqual(['3', `${last}/silent.html`])
      await p.close()
    }, 60_000)

    it('takes it from hq alone, and only as a ticket and plain paths', async () => {
      bird.seen.length = 0
      const { page: p, frame, why } = await served.open(browser, 'redraws.html')
      const was = await state(frame())
      const at = await served.folder('a2')
      const out = `http://127.0.0.1:${port}`
      for (const m of [
        { at: `${out}/t/a.b.c`, paths: ['data.json'] }, { at: `//127.0.0.1:${port}/t/a.b.c`, paths: ['data.json'] }, { at: `${at}/../x`, paths: ['data.json'] },
        { at, paths: ['../data.json'] }, { at, paths: ['a\\b'] }, { at, paths: [] }, { at, paths: 'data.json' }, { at },
      ]) await say(p, { type: ARTEFACT_PAGE_CHANGE_MESSAGE, ...m })
      // The page itself, to the wrapper above it.
      await frame()!.evaluate(new Function(`parent.postMessage(${JSON.stringify(pageChangeMessage(at, ['data.json']))}, '*')`) as () => void)
      await p.waitForTimeout(1000)
      expect(await state(frame()), why()).toEqual(was)
      expect(bird.seen).toEqual([])
      await p.close()
    }, 60_000)

    it('brings nothing out of the page, whether it redrew or not', async () => {
      for (const entry of ['redraws.html', 'silent.html', 'throws.html']) {
        const { p, why } = await handed(entry, ['data.json'])
        expect((await p.evaluate(() => (window as unknown as Window9).__messages)).filter(m => m.fromWrapper), why()).toEqual([])
        expect(bird.seen, why()).toEqual([])
        await p.close()
      }
    }, 60_000)
  })
}
