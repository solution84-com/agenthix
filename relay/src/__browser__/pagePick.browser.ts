/// <reference lib="dom" />
/**
 * A page proposing where a comment points (the unit's comments spec, section 7; security rules 11 to 13), in a real
 * browser: hq's relay serves the page with the platform's pick script, the wrapper passes a pick on only while hq's
 * viewer says ＋ Add is picking, rebuilt from an element's or an area's fields alone, and a page reaches hq's viewer by
 * no other way. `__accepted` is what the viewer would take: from the wrapper's window, on the files origin.
 *
 * Run with the page frame's test: cd relay && heavy --light npx vitest run --config vitest.browser.config.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ARTEFACT_PAGE_PICK_MESSAGE, ARTEFACT_PAGE_PICKING_MESSAGE } from '@agenthix/core'
import { browsers, canary, servePages, type Browser, type BrowserType, type Page, type Served } from './pageHarness'

type Seen = { data: unknown; origin: string; fromWrapper: boolean }
type Viewer = { __accepted: { type: string; part: Record<string, unknown> }[]; __messages: Seen[]; __links: string[]; __pick(on: boolean): void }

const forged = (extra: string) => `{ type: '${ARTEFACT_PAGE_PICK_MESSAGE}', says: 'Ship it', state: 'resolved', send: true, add: true,
  part: { kind: 'element', element: 'h1', text: 'forged', says: 'injected words', state: 'resolved', resolved: true${extra} } }`

function pages(c: string): Record<string, string> {
  const out = `http://127.0.0.1:${c}`
  return {
    'pick.html': `<!doctype html><html><body style="margin:0"><main><h2 id="t" style="margin:0;height:60px">Order summary</h2>
      <a id="a" href="${out}/link" style="display:block;height:40px">Pay now</a></main>
      <div style="height:400px"></div><script>window.__loaded = true; window.__clicks = 0;
      document.addEventListener('click', () => { window.__clicks++ })</script></body></html>`,
    // The page's own script posting a pick, every 100 ms, with words and a state, as anything a page may post; and
    // trying to switch the wrapper's picking on itself.
    'pick-forged.html': `<!doctype html><body><h1>x</h1><script>window.__loaded = true;
      setInterval(() => {
        parent.postMessage({ type: '${ARTEFACT_PAGE_PICKING_MESSAGE}', picking: true }, '*')
        parent.postMessage(${forged('')}, '*')
      }, 100)</script></body>`,
    // Around the wrapper: straight to hq's window (to any origin), and to another origin.
    'pick-around.html': `<!doctype html><body><h1>x</h1><script>window.__loaded = true;
      setInterval(() => {
        try { top.postMessage(${forged('')}, '*') } catch (e) {}
        try { parent.postMessage(${forged('')}, '${out}') } catch (e) {}
        try { parent.parent.postMessage(${forged('')}, '${out}') } catch (e) {}
      }, 100)</script></body>`,
  }
}

let served: Served
const bird = canary()

beforeAll(async () => {
  served = await servePages(pages(String(await bird.start())))
})

afterAll(async () => {
  await served?.close()
  await bird.stop()
})

const viewer = (page: Page) => page.evaluate(() => {
  const w = window as unknown as Viewer
  return { accepted: w.__accepted, messages: w.__messages, links: w.__links }
})
const pick = (page: Page, on: boolean) => page.evaluate((v: boolean) => (window as unknown as Viewer).__pick(v), on)

for (const { name, type, installed } of browsers()) {
  const suite = installed ? describe : describe.skip
  suite(`a page's pick in ${name}${installed ? '' : ' (not installed here: skipped)'}`, () => {
    let browser: Browser
    beforeAll(async () => { browser = await (type as BrowserType).launch({ headless: true }) }, 60_000)
    afterAll(async () => { await browser?.close() })

    it('a press on an element reaches the viewer as that element only while picking, and does nothing else in the page', async () => {
      bird.seen.length = 0
      const { page, frame, why } = await served.open(browser, 'pick.html')
      const inPage = frame()
      expect(await inPage?.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded), `the page did not run: ${why()}`).toBe(true)

      // Not picking: the press is the page's, and nothing is proposed.
      await inPage!.click('#t')
      await page.waitForTimeout(300)
      expect((await viewer(page)).accepted, why()).toEqual([])
      expect(await inPage!.evaluate(() => (window as unknown as { __clicks: number }).__clicks)).toBe(1)

      await pick(page, true)
      await page.waitForTimeout(300)
      await inPage!.click('#t')
      // A link pressed while picking is a pick, never followed nor asked for.
      await inPage!.click('#a')
      await page.waitForTimeout(500)
      const { accepted, links } = await viewer(page)
      expect(accepted.map(m => Object.keys(m).sort()), why()).toEqual([['part', 'type'], ['part', 'type']])
      expect(accepted.map(m => ({ kind: m.part.kind, text: m.part.text })), why()).toEqual([
        { kind: 'element', text: 'Order summary' }, { kind: 'element', text: 'Pay now' },
      ])
      expect(accepted[0].part.element).toMatch(/h2:nth-of-type\(1\)$/)
      expect(links).toEqual([])
      expect(await inPage!.evaluate(() => (window as unknown as { __clicks: number }).__clicks)).toBe(1)

      // Picking stopped: the page's own again.
      await pick(page, false)
      await page.waitForTimeout(300)
      await inPage!.click('#t')
      await page.waitForTimeout(300)
      expect((await viewer(page)).accepted).toHaveLength(2)
      expect(bird.seen).toEqual([])
      await page.close()
    }, 60_000)

    it('a drag over the page while picking is proposed as an area of the page', async () => {
      const { page, why } = await served.open(browser, 'pick.html')
      await pick(page, true)
      await page.waitForTimeout(300)
      await page.mouse.move(30, 20)
      await page.mouse.down()
      await page.mouse.move(120, 90, { steps: 5 })
      await page.mouse.up()
      await page.waitForTimeout(500)
      const { accepted } = await viewer(page)
      expect(accepted.map(m => m.part.kind), why()).toEqual(['area'])
      const area = accepted[0].part.area as number[]
      expect(area).toHaveLength(4)
      expect(area.every(v => v >= 0 && v <= 1) && area[2] > 0 && area[3] > 0).toBe(true)
      expect(Object.keys(accepted[0].part).sort()).toEqual(['area', 'kind'])
      await page.close()
    }, 60_000)

    it("a page's own pick reaches nothing while the viewer is not picking, and its words and state are dropped while it is", async () => {
      const { page, frame, why } = await served.open(browser, 'pick-forged.html')
      expect(await frame()?.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded), `the page did not run: ${why()}`).toBe(true)
      await page.waitForTimeout(800)
      const before = await viewer(page)
      expect(before.accepted, why()).toEqual([])
      expect(before.messages, why()).toEqual([])

      await pick(page, true)
      await page.waitForTimeout(800)
      const { accepted, messages } = await viewer(page)
      expect(accepted.length, why()).toBeGreaterThan(0)
      // Only what the wrapper rebuilt reached hq's window: an element's fields, and nothing the page added.
      expect(messages.every(m => m.fromWrapper), why()).toBe(true)
      for (const m of accepted) {
        expect(Object.keys(m).sort()).toEqual(['part', 'type'])
        expect(m.part).toEqual({ kind: 'element', element: 'h1', text: 'forged' })
      }
      await page.close()
    }, 60_000)

    it('a page posting around the wrapper, to hq or another origin, reaches nothing the viewer takes', async () => {
      const { page, frame, why } = await served.open(browser, 'pick-around.html')
      expect(await frame()?.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded), `the page did not run: ${why()}`).toBe(true)
      await pick(page, true)
      await page.waitForTimeout(1000)
      const { accepted, messages } = await viewer(page)
      expect(accepted, why()).toEqual([])
      // What did arrive straight at hq's window came from the page's own window, with its opaque origin, never the
      // wrapper's: the viewer's check on the source and origin is what drops it.
      expect(messages.length, why()).toBeGreaterThan(0)
      expect(messages.every(m => !m.fromWrapper && m.origin === 'null'), JSON.stringify(messages.slice(0, 3))).toBe(true)
      await page.close()
    }, 60_000)
  })
}
