/**
 * The platform's pick script as a page runs it (core's `pagePick.ts`), in a document: while hq says ＋ Add is picking,
 * it says where the element under the pointer is drawn, or the box being dragged, as a rectangle alone, once a frame
 * and only when it moved; it says nothing while not picking.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARTEFACT_PAGE_PICK_SCRIPT, ARTEFACT_PAGE_PICKING_MESSAGE, ARTEFACT_PAGE_POINTING_MESSAGE } from '@agenthix/core'

const box = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect

let posted: { mock: { calls: unknown[][] }; mockRestore: () => void }
const frames: FrameRequestCallback[] = []
const flush = () => { while (frames.length) frames.shift()!(0) }
let heading: HTMLElement
const pointings = () => posted.mock.calls.map(([m]: unknown[]) => m as { type: string; rect?: unknown }).filter(m => m.type === ARTEFACT_PAGE_POINTING_MESSAGE)
const picking = (on: boolean) => window.dispatchEvent(new MessageEvent('message', { data: { type: ARTEFACT_PAGE_PICKING_MESSAGE, picking: on }, source: window }))
const pointer = (type: string, target: Element, x: number, y: number) => {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }))
  flush()
}

beforeAll(() => {
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
  document.body.innerHTML = '<main><h1>Faster checkout, one page.</h1></main>'
  heading = document.querySelector('h1')!
  heading.getBoundingClientRect = () => box(40, 60, 500, 48)
  new Function(ARTEFACT_PAGE_PICK_SCRIPT)()
})
beforeEach(() => {
  posted?.mockRestore()
  posted = vi.spyOn(window, 'postMessage').mockImplementation(() => {}) as unknown as typeof posted
})

describe("the page's pick script, pointing @SC-2255", () => {
  it('says nothing while not picking', () => {
    pointer('pointermove', heading, 100, 80)
    expect(pointings()).toEqual([])
  })

  it('says where the element under the pointer is, once while it stays on it', () => {
    picking(true)
    pointer('pointermove', heading, 100, 80)
    pointer('pointermove', heading, 120, 82)
    expect(pointings()).toEqual([{ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: [40, 60, 500, 48] }])
  })

  it('says the box being dragged while dragging', () => {
    picking(true)
    pointer('pointerdown', heading, 100, 80)
    pointer('pointermove', heading, 160, 140)
    expect(pointings().at(-1)).toEqual({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: [100, 80, 60, 60] })
    pointer('pointerup', heading, 160, 140)
    picking(false)
  })

  it('says none when the pointer goes out of the page, and not when it goes to another element', () => {
    picking(true)
    pointer('pointermove', heading, 100, 80)
    heading.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: null }))
    flush()
    expect(pointings().at(-1)).toEqual({ type: ARTEFACT_PAGE_POINTING_MESSAGE, rect: null })
    pointer('pointermove', heading, 100, 80)
    const before = pointings().length
    heading.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }))
    flush()
    expect(pointings()).toHaveLength(before)
    picking(false)
  })
})
