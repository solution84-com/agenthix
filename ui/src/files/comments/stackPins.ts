import type { CommentPinInput } from './rendererComments'

/**
 * A pin where its part is drawn now, relative to the layer. `free`: drawn at its own left (an area's corner, a part
 * over a framed page), so pins side by side are apart; otherwise it is in the gutter, where pins level with each other
 * would overlap.
 */
export type PlacedPin = CommentPinInput & { top: number; left: number; free?: boolean }

/** Comments at one spot: one pin, its number the lowest, with a count when there are several. */
export type PinStack = { ids: string[]; n: number; count: number; top: number; left: number; words: string; free?: boolean }

/** Pins closer than this, top to top, would overlap: they are drawn as one. */
const SAME_SPOT = 16

export function stackPins(pins: readonly PlacedPin[]): PinStack[] {
  const sorted = [...pins].sort((a, b) => a.top - b.top || a.n - b.n)
  const stacks: PinStack[] = []
  for (const pin of sorted) {
    const at = stacks.find(s => Math.abs(pin.top - s.top) < SAME_SPOT && (!pin.free || !s.free || Math.abs(pin.left - s.left) < SAME_SPOT))
    if (at) {
      at.ids.push(pin.id)
      at.count += 1
      at.n = Math.min(at.n, pin.n)
    } else {
      stacks.push({ ids: [pin.id], n: pin.n, count: 1, top: pin.top, left: pin.left, words: pin.words, ...(pin.free && { free: true }) })
    }
  }
  return stacks
}

/** A pin's accessible name: its number, its first words and, for a stack, its count. */
export function pinLabel(stack: PinStack): string {
  const first = stack.words.length > 60 ? `${stack.words.slice(0, 57)}…` : stack.words
  return stack.count > 1 ? `Comments ${stack.n} and ${stack.count - 1} more here, ${first}` : `Comment ${stack.n}, ${first}`
}
