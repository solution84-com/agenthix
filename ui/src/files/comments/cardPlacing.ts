/**
 * Where a pin's card goes so it never runs off what shows it (the owner's walk, 28 Nov): under its pin when it fits;
 * above it near the bottom; beside it when neither fits, as tall as the space allows, scrolling inside. All in the
 * coordinates of the box the card is placed in, with `bounds` the part of that box that is seen (the window and every
 * clipping box around it).
 */

/** How far the card sits below its pin's top, and its widest. */
export const CARD_BELOW = 30
export const CARD_WIDTH = 330
/** The pin's size and the gap between the pin and a card above or beside it. */
const PIN = 24
const GAP = 6
/** The card keeps this far from the edges of what is seen. */
export const CARD_MARGIN = 8
/** The least height a card is given, even where less is seen: its first line and the start of the second. */
const CARD_MIN_HEIGHT = 96

export type CardBounds = { top: number; left: number; bottom: number; right: number }
export type CardPlace = { top: number; left: number; maxHeight: number; side: 'below' | 'above' | 'beside' }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))

export function placeCard(pin: { top: number; left: number }, size: { width: number; height: number }, bounds: CardBounds): CardPlace {
  const top = bounds.top + CARD_MARGIN
  const bottom = bounds.bottom - CARD_MARGIN
  const leftMost = bounds.left + CARD_MARGIN
  const rightMost = Math.max(leftMost, bounds.right - CARD_MARGIN - size.width)
  const under = pin.top + CARD_BELOW
  const roomBelow = bottom - under
  const aboveEnd = pin.top - GAP
  const roomAbove = aboveEnd - top
  const atPin = clamp(pin.left, leftMost, rightMost)

  if (size.height <= roomBelow) return { top: under, left: atPin, maxHeight: Math.max(roomBelow, CARD_MIN_HEIGHT), side: 'below' }
  if (size.height <= roomAbove) return { top: aboveEnd - size.height, left: atPin, maxHeight: roomAbove, side: 'above' }

  // Neither fits: beside the pin (to its right, or its left near the right edge), as tall as what is seen.
  const room = Math.max(bottom - top, CARD_MIN_HEIGHT)
  const height = Math.min(size.height, room)
  const right = pin.left + PIN + GAP
  const left = right + size.width <= bounds.right - CARD_MARGIN ? right : pin.left - GAP - size.width
  return { top: clamp(pin.top - height / 3, top, Math.max(top, bottom - height)), left: clamp(left, leftMost, rightMost), maxHeight: room, side: 'beside' }
}

/** The part of the window that `el`'s clipping boxes leave seen, in the coordinates of `container`. */
export function seenBounds(el: Element, container: Element): CardBounds {
  const view = el.ownerDocument.defaultView
  let top = 0, left = 0
  let bottom = view?.innerHeight ?? Infinity
  let right = view?.innerWidth ?? Infinity
  for (let at: Element | null = el.parentElement; at; at = at.parentElement) {
    const style = view?.getComputedStyle(at)
    if (!style || (style.overflowX === 'visible' && style.overflowY === 'visible')) continue
    const r = at.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    top = Math.max(top, r.top); left = Math.max(left, r.left); bottom = Math.min(bottom, r.bottom); right = Math.min(right, r.right)
  }
  const origin = container.getBoundingClientRect()
  return { top: top - origin.top, left: left - origin.left, bottom: bottom - origin.top, right: right - origin.left }
}
