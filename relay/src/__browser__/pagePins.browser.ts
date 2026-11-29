/// <reference lib="dom" />
/**
 * Where a page's pins go (core's `pagePins.ts`), in a real browser: hq's viewer tells the wrapper each pin's part under
 * its index, the platform's pin script in the page finds it (by its selector and text, by its text alone, or an area)
 * and reports where it is drawn, again after the page scrolls; the wrapper passes back only keys with a rectangle or
 * `lost`, and only while it holds parts. Nothing the page adds reaches hq's window through the wrapper.
 *
 * Run: cd relay && heavy --light npx vitest run --config vitest.browser.config.ts src/__browser__/pagePins.browser.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ARTEFACT_PAGE_PINS_MESSAGE, ARTEFACT_PAGE_PLACES_MESSAGE } from '@agenthix/core'
import { browsers, canary, servePages, type Browser, type BrowserType, type Page, type Served } from './pageHarness'

type Seen = { data: { type?: string; places?: Record<string, unknown>[] }; origin: string; fromWrapper: boolean }
type Viewer = { __messages: Seen[] }

const pages: Record<string, string> = {
  'pins.html': `<!doctype html><html><body style="margin:0"><main><div style="height:100px"></div>
    <h2 id="t" style="margin:0;height:40px">Order summary</h2><p style="margin:0;height:30px">Pay by card</p></main>
    <div style="height:2000px"></div><script>window.__loaded = true</script></body></html>`,
  // The page's own script reporting places of its choosing, with extra fields, every 100 ms.
  'pins-forged.html': `<!doctype html><body><h1>x</h1><script>window.__loaded = true;
    setInterval(() => parent.postMessage({ type: '${ARTEFACT_PAGE_PLACES_MESSAGE}', says: 'x',
      places: [{ key: 0, rect: [1, 2, 3, 4], says: 'injected', id: 'c1' }, { key: 'x', lost: true }, { key: 5, rect: [1, 2] }] }, '*'), 100)</script></body>`,
}

const parts = [
  { key: 0, kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > h2:nth-of-type(1)', text: 'Order summary' },
  { key: 1, kind: 'element', element: 'html > body > nope', text: 'Pay by card', says: 'not passed on' },
  { key: 2, kind: 'area', area: [0, 0.5, 0.5, 0.01] },
  { key: 3, kind: 'element', element: 'html > body > h3', text: 'Not in the page' },
]

let served: Served
const bird = canary()

beforeAll(async () => {
  await bird.start()
  served = await servePages(pages)
})

afterAll(async () => {
  await served?.close()
  await bird.stop()
})

const tellPins = (page: Page, list: unknown[], reveal: number | null = null) => page.evaluate((a: { list: unknown[]; reveal: number | null; type: string }) => {
  const w = document.getElementById('w') as HTMLIFrameElement
  w.contentWindow!.postMessage({ type: a.type, parts: a.list, reveal: a.reveal }, new URL(w.src).origin)
}, { list, reveal, type: ARTEFACT_PAGE_PINS_MESSAGE })
const placed = (page: Page) => page.evaluate(() => (window as unknown as Viewer).__messages)
const lastPlaces = (seen: Seen[]) => [...seen].reverse().find(m => m.data?.type === ARTEFACT_PAGE_PLACES_MESSAGE)

for (const { name, type, installed } of browsers()) {
  const suite = installed ? describe : describe.skip
  suite(`a page's pins in ${name}${installed ? '' : ' (not installed here: skipped)'}`, () => {
    let browser: Browser
    beforeAll(async () => { browser = await (type as BrowserType).launch({ headless: true }) }, 60_000)
    afterAll(async () => { await browser?.close() })

    it('finds each part, says which it cannot, and reports again after a scroll', async () => {
      const { page, frame, why } = await served.open(browser, 'pins.html')
      expect(await frame()?.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded), `the page did not run: ${why()}`).toBe(true)
      await page.waitForTimeout(300)
      expect((await placed(page)).filter(m => m.data?.type === ARTEFACT_PAGE_PLACES_MESSAGE), why()).toEqual([])

      await tellPins(page, parts)
      await page.waitForTimeout(500)
      const first = lastPlaces(await placed(page))
      expect(first, why()).toBeTruthy()
      expect(first!.fromWrapper).toBe(true)
      const places = first!.data.places!
      expect(places.map(p => Object.keys(p).sort())).toEqual([['key', 'rect'], ['key', 'rect'], ['key', 'rect'], ['key', 'lost']])
      const rect = (k: number) => places.find(p => p.key === k)!.rect as number[]
      expect(rect(0)[1]).toBe(100)
      expect(rect(0)[3]).toBe(40)
      // Found by its text alone, the selector being wrong.
      expect(rect(1)[1]).toBe(140)
      expect(rect(2)[2]).toBeGreaterThan(0)

      await frame()!.evaluate(() => window.scrollTo(0, 60))
      await page.waitForTimeout(500)
      expect(lastPlaces(await placed(page))!.data.places!.find(p => p.key === 0)!.rect).toEqual([0, 40, expect.any(Number), 40])

      // Told to scroll to the part named: the page scrolls to it.
      await tellPins(page, parts, 2)
      await page.waitForTimeout(500)
      expect(await frame()!.evaluate(() => window.scrollY)).toBeGreaterThan(500)

      // Told there are none: it reports nothing more.
      await tellPins(page, [])
      await page.waitForTimeout(300)
      const count = (await placed(page)).length
      await frame()!.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(400)
      expect((await placed(page)).length).toBe(count)
      expect(bird.seen).toEqual([])
      await page.close()
    }, 60_000)

    it("passes on a page's own places only while it holds parts, rebuilt to keys and rectangles", async () => {
      const { page, frame, why } = await served.open(browser, 'pins-forged.html')
      expect(await frame()?.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded), `the page did not run: ${why()}`).toBe(true)
      await page.waitForTimeout(600)
      expect((await placed(page)).filter(m => m.fromWrapper), why()).toEqual([])
      await tellPins(page, [parts[0]])
      await page.waitForTimeout(600)
      const fromWrapper = (await placed(page)).filter(m => m.fromWrapper)
      expect(fromWrapper.length, why()).toBeGreaterThan(0)
      for (const m of fromWrapper) {
        expect(Object.keys(m.data).sort()).toEqual(['places', 'type'])
        for (const p of m.data.places!) expect(Object.keys(p).sort()).toEqual('lost' in p ? ['key', 'lost'] : ['key', 'rect'])
        expect(JSON.stringify(m.data)).not.toMatch(/injected|c1|says/)
      }
      await page.close()
    }, 60_000)
  })
}
