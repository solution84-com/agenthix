/** Where a flow's cards and lines are, in pixels: pure, over its layout. */
import type { FlowEdge, FlowLayout, FlowNode } from '../../flowLayout'

export const CARD_W = 230
export const CARD_H = 88
const COL = CARD_W + 72
const ROW = CARD_H + 20

export const flowWidth = (l: Pick<FlowLayout, 'cols'>) => l.cols * COL - (COL - CARD_W)
export const flowHeight = (l: Pick<FlowLayout, 'rows'>) => (l.rows.max - l.rows.min + 1) * ROW - (ROW - CARD_H)
export const placeOf = (l: Pick<FlowLayout, 'rows'>, s: { col: number; row: number }) => ({ x: s.col * COL, y: (s.row - l.rows.min) * ROW })

/** One S from a card's right edge to the next's left, straight across each column it passes. */
export function lineOf(l: Pick<FlowLayout, 'rows'>, edge: FlowEdge, from: FlowNode, to: FlowNode): string {
  const mid = CARD_H / 2
  const start = placeOf(l, from)
  let x = start.x + CARD_W, y = start.y + mid
  let d = `M ${x} ${y}`
  const curveTo = (p: { x: number; y: number }) => {
    const half = (x + p.x) / 2
    d += ` C ${half} ${y}, ${half} ${p.y + mid}, ${p.x} ${p.y + mid}`
    x = p.x
    y = p.y + mid
  }
  for (const slot of edge.via) {
    curveTo(placeOf(l, slot))
    x += CARD_W
    d += ` L ${x} ${y}`
  }
  curveTo(placeOf(l, to))
  return d
}

export const MIN_ZOOM = 0.3
export const MAX_ZOOM = 1.5
/** In tenths, kept between the two. */
export const zoomed = (now: number, by: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((now + by) * 10) / 10))
/** As large as shows the widest flow whole, and never larger than it is drawn at rest. */
export const fitting = (room: number, widest: number) => Math.min(1, Math.max(MIN_ZOOM, Math.floor((room / Math.max(1, widest)) * 100) / 100))
