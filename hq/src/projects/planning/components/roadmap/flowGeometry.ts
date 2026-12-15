/** Where a flow's cards and lines are, in pixels: pure, over its layout. */
import type { FlowEdge, FlowLayout, FlowNode } from '../../flowLayout'

/** Every card of a roadmap is this wide, and in Flow this high, those that stand loose too: Flow has a line more to say on one. */
export const CARD_W = 256
export const CARD_H = 114
export const CARD_H_IN_CARDS = 94
const COL_GAP = 72, ROW_GAP = 30
const COL = CARD_W + COL_GAP
const ROW = CARD_H + ROW_GAP

/** An open group's frame: the room inside its edge, its head, and between its cards. */
const FRAME = 12, GROUP_GAP = 12, HEAD = 40

type Group = Extract<FlowNode, { kind: 'group' }>
/** An open group's size, and its cards' places in it: one over each column it spans. */
export function frameOf({ span, cards }: Pick<Group, 'span' | 'cards'>): { width: number; height: number; head: number; padding: number; gap: number } {
  const rows = Math.ceil(cards.length / span)
  return { width: span * COL - COL_GAP, head: HEAD, padding: FRAME, gap: GROUP_GAP, height: HEAD + rows * (CARD_H + GROUP_GAP) - GROUP_GAP + FRAME }
}

/** The room the milestone's flag and its name take beside the finish line (RD8f), however short the name. */
export const FINISH_W = 208

type Rows = Pick<FlowLayout, 'rows' | 'under'>
export type Point = { x: number; y: number }

/** How much lower than a card an open group reaches. */
const beyond = (n: FlowNode) => (n.kind === 'group' && n.open ? frameOf(n).height - CARD_H : 0)
const total = (under: readonly FlowNode[]) => under.reduce((sum, n) => sum + beyond(n), 0)

/** Where the finish line stands; none where there is no milestone. */
export const finishAt = (l: Pick<FlowLayout, 'nodes'>): number | null => { const end = l.nodes.find(n => n.kind === 'milestone'); return end ? end.col * COL : null }
export const flowWidth = (l: Pick<FlowLayout, 'cols' | 'nodes'>) => { const finish = finishAt(l); return finish === null ? l.cols * COL - COL_GAP : finish + FINISH_W }
/** A line that goes back runs beneath its row, the last one's too. */
export const flowHeight = (l: Rows & Pick<FlowLayout, 'edges'>) => (l.rows.max - l.rows.min + 1) * ROW - (l.edges.some(e => e.back) ? 0 : ROW_GAP) + total(l.under)
/** What is below an open group stands that much lower. */
export const placeOf = (l: Rows, s: { col: number; row: number }): Point => ({ x: s.col * COL, y: (s.row - l.rows.min) * ROW + total(l.under.filter(n => n.row < s.row)) })
/** Where something stands and how large: a card; an open group, its left edge where a card's is; or the finish line, with its name, beside everything that leads to it. */
export function boxOf(l: Rows, n: FlowNode): Point & { width: number; height: number } {
  const { x, y } = placeOf(l, n)
  if (n.kind === 'milestone') return { x, y: 0, width: FINISH_W, height: placeOf(l, { col: 0, row: l.rows.max }).y + CARD_H + total(l.under.filter(u => u.row === l.rows.max)) }
  if (n.kind !== 'group' || !n.open) return { x, y, width: CARD_W, height: CARD_H }
  const { width, height } = frameOf(n)
  return { x, y, width, height }
}

const halfway = (a: Point, b: Point, t: number): Point => {
  const half = (a.x + b.x) / 2, u = 1 - t
  return { x: u ** 3 * a.x + 3 * u * t * half + t ** 3 * b.x, y: (u ** 3 + 3 * u * u * t) * a.y + (3 * u * t * t + t ** 3) * b.y }
}

/** A line's path, and the places along it its number may stand, the best first. */
export type Drawn = { d: string; places: Point[] }

/** One S from a card's right edge to the next's left, straight across each column it passes. */
function onward(l: Rows, edge: FlowEdge, from: FlowNode, to: FlowNode): Drawn {
  // From an open group, halfway down its frame.
  const mid = CARD_H / 2, start = boxOf(l, from)
  let at: Point = { x: start.x + start.width, y: start.y + start.height / 2 }
  let d = `M ${at.x} ${at.y}`
  const places: Point[] = []
  const curveTo = (slot: { col: number; row: number }) => {
    const p = placeOf(l, slot), end = { x: p.x, y: p.y + mid }, half = (at.x + end.x) / 2
    d += ` C ${half} ${at.y}, ${half} ${end.y}, ${end.x} ${end.y}`
    places.push(...[0.5, 0.25, 0.75].map(t => halfway(at, end, t)))
    at = end
  }
  for (const slot of edge.via) {
    curveTo(slot)
    at = { x: at.x + CARD_W, y: at.y }
    d += ` L ${at.x} ${at.y}`
  }
  // The finish line is as tall as all that leads to it, so each line goes straight to it.
  if (to.kind === 'milestone') {
    const end = placeOf(l, to).x
    d += ` L ${end} ${at.y}`
    places.push({ x: (at.x + end) / 2, y: at.y })
  } else curveTo(to)
  return { d, places }
}

/** Back to a card further left, in the room between rows and between columns, so it never runs under a card. `nth` keeps two of them apart. */
function backward(l: Rows, from: FlowNode, to: FlowNode, nth: number): Drawn {
  const a = placeOf(l, from), b = placeOf(l, to), room = ROW_GAP / 2 + ((nth % 3) - 1) * 6
  const out = { x: a.x + CARD_W * 0.6, y: a.y + CARD_H }, into = { x: b.x + CARD_W * 0.4, y: b.y + CARD_H }
  const under = out.y + room
  const beside = b.x + CARD_W + COL_GAP / 2 + ((nth % 3) - 1) * 6
  const turn = from.row === to.row ? '' : ` H ${beside} V ${into.y + room}`
  const first = from.row === to.row ? into.x : beside
  return { d: `M ${out.x} ${out.y} V ${under}${turn} H ${into.x} V ${into.y}`, places: [0.5, 0.3, 0.7].map(t => ({ x: out.x + (first - out.x) * t, y: under })) }
}

export const lineOf = (l: Rows, edge: FlowEdge, from: FlowNode, to: FlowNode, nth = 0): Drawn => (edge.back ? backward(l, from, to, nth) : onward(l, edge, from, to))

const NUMBER = 26
/** Where each line's number stands: on its own line, and clear of the others' where one of its places is. */
export function numbersOf(lines: readonly Drawn[]): Point[] {
  const taken: Point[] = []
  for (const { places } of lines) {
    const free = places.find(p => taken.every(t => Math.abs(t.x - p.x) >= NUMBER || Math.abs(t.y - p.y) >= NUMBER))
    taken.push(free ?? places[0]!)
  }
  return taken
}

export const MIN_ZOOM = 0.3
export const MAX_ZOOM = 1.5
/** In tenths, kept between the two. */
export const zoomed = (now: number, by: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((now + by) * 10) / 10))
/** As large as shows the widest flow whole, and never larger than it is drawn at rest. */
export const fitting = (room: number, widest: number) => Math.min(1, Math.max(MIN_ZOOM, Math.floor((room / Math.max(1, widest)) * 100) / 100))
