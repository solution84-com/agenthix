/**
 * The platform's pin script as a page runs it (core's `pagePins.ts`), in a document: it finds each part by its
 * selector with the same text, then by its text alone, and keeps a part whose selector still finds an element whose
 * text changed only with evidence it is the same element: its text close to the old text, or an id in the selector
 * (the owner's walks, 28 Nov: a reworded headline keeps its pin; a removed paragraph never moves to the next one).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARTEFACT_PAGE_PIN_SCRIPT, ARTEFACT_PAGE_PINS_MESSAGE, ARTEFACT_PAGE_PLACES_MESSAGE } from '@agenthix/core'

const box = (left: number, top: number) =>
  ({ left, top, width: 100, height: 20, right: left + 100, bottom: top + 20, x: left, y: top, toJSON: () => ({}) }) as DOMRect

let posted: { mock: { calls: unknown[][] }; mockRestore: () => void }
const frames: FrameRequestCallback[] = []
const flush = () => { while (frames.length) frames.shift()!(0) }
type Place = { key: number; rect?: number[]; lost?: true }
const lastPlaces = (): Place[] => {
  const all = posted.mock.calls.map(([m]: unknown[]) => m as { type: string; places?: Place[] }).filter(m => m.type === ARTEFACT_PAGE_PLACES_MESSAGE)
  return all.at(-1)?.places ?? []
}
const ask = (parts: unknown[]) => {
  window.dispatchEvent(new MessageEvent('message', { data: { type: ARTEFACT_PAGE_PINS_MESSAGE, parts, reveal: null }, source: window }))
  flush()
}
const page = (html: string) => {
  document.body.innerHTML = html
  document.querySelectorAll<HTMLElement>('body *').forEach((el, i) => { el.getBoundingClientRect = () => box(10, 40 * (i + 1)) })
}
const headline = { key: 0, kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > h1:nth-of-type(1)', text: 'Storefront 2.0 launches 1 December 2026' }

beforeAll(() => {
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
  new Function(ARTEFACT_PAGE_PIN_SCRIPT)()
})
beforeEach(() => {
  posted?.mockRestore()
  posted = vi.spyOn(window, 'postMessage').mockImplementation(() => {}) as unknown as typeof posted
})

describe("the page's pin script, finding a part again @SC-2255", () => {
  it('finds the element by its selector with the same text', () => {
    page('<main><h1>Storefront 2.0 launches 1 December 2026</h1></main>')
    ask([headline])
    expect(lastPlaces()).toEqual([{ key: 0, rect: [10, 80, 100, 20] }])
  })

  it('keeps the pin on the element its selector finds when only its text changed', () => {
    page('<main><h1>Storefront 2.0: 1 December</h1></main>')
    ask([headline])
    expect(lastPlaces()).toEqual([{ key: 0, rect: [10, 80, 100, 20] }])
  })

  it('follows the text before the selector, when an element put before it moved what the selector finds', () => {
    page('<main><h1>A new banner</h1><h1>Storefront 2.0 launches 1 December 2026</h1></main>')
    ask([headline])
    expect(lastPlaces()).toEqual([{ key: 0, rect: [10, 120, 100, 20] }])
  })

  it('keeps the pin on the walk\'s reword, "Storefront 2.0 is here"', () => {
    page('<main><h1>Storefront 2.0 is here</h1></main>')
    ask([headline])
    expect(lastPlaces()).toEqual([{ key: 0, rect: [10, 80, 100, 20] }])
  })

  it('is lost when its paragraph was removed and the selector now names the paragraph after it', () => {
    const removed = { key: 0, kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > p:nth-of-type(2)', text: 'Checkout is faster: one tap with saved cards.', near: [10, 120] }
    page('<main><p>Storefront 2.0 launches on 1 December.</p><p>Try it when it goes live on launch day.</p></main>')
    ask([removed])
    expect(lastPlaces()).toEqual([{ key: 0, lost: true }])
  })

  it('is lost when a long paragraph was removed and the one after it, as long and on the same subject, took its place', () => {
    const was = 'Checkout is faster than ever before. Shoppers who come back can pay with the card they saved last time, in one tap, without typing the number again. New shoppers see a single page with their basket, the delivery choices and the payment form side by side, so nothing is hidden behind another step. The page remembers what was typed if the connection drops.'
    const next = 'Try it when it goes live on launch day. Every shop on the platform gets the new storefront at the same moment, with no setup needed from the shop owner. The old pages stay available for a week, so anyone who wants to compare the two can switch back from the settings page while the team collects feedback on what to improve next.'
    page(`<main><p>Storefront 2.0 launches on 1 December.</p><p>${next}</p></main>`)
    ask([{ key: 0, kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > p:nth-of-type(2)', text: was }])
    expect(lastPlaces()).toEqual([{ key: 0, lost: true }])
    // Reworded in a few places, the same paragraph keeps its pin.
    page(`<main><p>Storefront 2.0 launches on 1 December.</p><p>${was.replace('than ever before', 'now').replace('in one tap', 'with a single tap')}</p></main>`)
    ask([{ key: 0, kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > p:nth-of-type(2)', text: was }])
    expect(lastPlaces()).toEqual([{ key: 0, rect: [10, 120, 100, 20] }])
  })

  it('keeps the pin on an element named by an id in the selector\'s last step, however its text changed', () => {
    page('<main><p id="launch-date">Launching soon</p></main>')
    ask([{ key: 0, kind: 'element', element: 'main > p#launch-date', text: 'Storefront 2.0 launches 1 December 2026' }])
    expect(lastPlaces()).toEqual([{ key: 0, rect: [10, 80, 100, 20] }])
  })

  it('takes an id earlier in the selector as no evidence: the last step is still a position', () => {
    page('<main id="news"><p>Storefront 2.0 launches on 1 December.</p><p>Try it when it goes live on launch day.</p></main>')
    ask([{ key: 0, kind: 'element', element: '#news > p:nth-of-type(2)', text: 'Checkout is faster: one tap with saved cards.' }])
    expect(lastPlaces()).toEqual([{ key: 0, lost: true }])
  })

  it('is lost only when nothing is found: the selector finds nothing and the text is nowhere', () => {
    page('<main><p>The headline was removed.</p></main>')
    ask([headline])
    expect(lastPlaces()).toEqual([{ key: 0, lost: true }])
  })
})
