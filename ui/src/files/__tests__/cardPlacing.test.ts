/**
 * Where a pin's card goes (the owner's walk, 28 Nov: the pop-up ran off the screen): under its pin when it fits, above
 * it near the bottom, beside it when neither fits, always inside what is seen, scrolling inside when it is taller.
 */
import { describe, expect, it } from 'vitest'
import { CARD_BELOW, CARD_MARGIN, placeCard } from '../comments/cardPlacing'

const seen = { top: 0, left: 0, bottom: 800, right: 1200 }
const size = { width: 330, height: 200 }
const inside = (p: { top: number; left: number; maxHeight: number }, h: number, b = seen) => {
  expect(p.top).toBeGreaterThanOrEqual(b.top + CARD_MARGIN)
  expect(p.top + Math.min(h, p.maxHeight)).toBeLessThanOrEqual(b.bottom - CARD_MARGIN)
  expect(p.left).toBeGreaterThanOrEqual(b.left + CARD_MARGIN)
  expect(p.left + 330).toBeLessThanOrEqual(b.right - CARD_MARGIN)
}

describe("a pin's card, placed", () => {
  it('opens under its pin when it fits there', () => {
    expect(placeCard({ top: 100, left: 300 }, size, seen)).toMatchObject({ top: 100 + CARD_BELOW, left: 300, side: 'below' })
  })

  it('opens upward near the bottom of what is seen, ending just above its pin', () => {
    const p = placeCard({ top: 700, left: 300 }, size, seen)
    expect(p).toMatchObject({ side: 'above', top: 700 - 6 - 200 })
    inside(p, 200)
  })

  it('is moved in from the right edge, and never starts past the left one', () => {
    expect(placeCard({ top: 100, left: 1100 }, size, seen).left).toBe(1200 - CARD_MARGIN - 330)
    expect(placeCard({ top: 100, left: -40 }, size, seen).left).toBe(CARD_MARGIN)
  })

  it('goes beside its pin, as tall as what is seen and scrolling inside, when it fits neither under nor above', () => {
    const tall = { width: 330, height: 2000 }
    const p = placeCard({ top: 400, left: 100 }, tall, seen)
    expect(p.side).toBe('beside')
    expect(p.left).toBe(100 + 24 + 6)
    expect(p.maxHeight).toBe(800 - 2 * CARD_MARGIN)
    inside(p, 2000)
    // Near the right edge it goes to the pin's left.
    expect(placeCard({ top: 400, left: 1000 }, tall, seen).left).toBe(1000 - 6 - 330)
  })

  it('stays inside the frame it is drawn over when the frame is smaller than the window', () => {
    const frame = { top: -120, left: 0, bottom: 380, right: 700 }
    const p = placeCard({ top: 300, left: 600 }, { width: 330, height: 300 }, frame)
    inside(p, 300, frame)
  })
})
