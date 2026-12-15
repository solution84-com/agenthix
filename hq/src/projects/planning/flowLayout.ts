/**
 * A milestone's cards drawn by what waits for what (roadmap.md RD8), worked out and never placed by hand. Columns by how
 * long a path leads to a card; the longest chain, ending at the milestone, along the middle row, or the top one of a tall
 * flow; everything else above and below, beside what it connects to. Two cards may wait for each other, and longer rounds
 * arise, each link through other tasks: the lines that close a round go back, and no column is decided by them. Pure, over
 * the server's own words for what each card waits for (`flow.ts`).
 */
import type { CardFlow, Elsewhere, LinksBetween, TaskLink } from './flow'
import type { RoadmapCard } from './roadmapTypes'

export type FlowNode = { id: string; col: number; row: number } & (
  | { kind: 'card'; card: RoadmapCard }
  /** The cards of one kind with no link, as one (`flowGroups.ts`): closed, a card wide; open, over `span` columns, its own the first of them. */
  | { kind: 'group'; which: GroupKind; cards: readonly RoadmapCard[]; open: boolean; span: number }
  /** The milestone's tasks in no card. */
  | { kind: 'ungrouped' }
  /** What it waits for that has no card here. */
  | { kind: 'elsewhere'; task: Omit<Elsewhere, keyof LinksBetween> }
  /** How many tasks one card waits for in projects the reader can't see. */
  | { kind: 'unseen'; count: number }
  | { kind: 'milestone' }
)
/** What the cards with no link are grouped by (RD8c), in their order. */
export const GROUP_KINDS = ['INITIATIVE', 'EPIC'] as const
export type GroupKind = (typeof GROUP_KINDS)[number]
type Slot = { col: number; row: number }
export type FlowEdge = {
  from: string
  to: string
  /** A line that skips columns goes through a place kept for it in each, so it never runs under a card. */
  via: Slot[]
  /** The links it stands for, the first few by their own tasks, and how many; none on a line to the milestone, or from what is out of sight. */
  links: readonly TaskLink[]
  count: number
  /** It closes a round, so it goes from right to left. */
  back: boolean
  /** From what has no links, to the milestone: drawn however many lines there are. */
  loose?: true
}
export type FlowLayout = {
  /** The order the keyboard goes through them: left to right, then top to bottom. */
  nodes: FlowNode[]
  edges: FlowEdge[]
  /** The longest chain, in order, ending at the milestone where there is one. */
  chain: string[]
  /** Too many lines, or crossings, to draw each of them at rest. */
  dense: boolean
  cols: number
  rows: { min: number; max: number }
  /** What has no links, under all the rest, each in a row of its own. */
  under: FlowNode[]
}

export const MILESTONE_NODE = 'milestone'
const MANY_LINES = 24
const MANY_CROSSINGS = 4
/** More rows than this above the longest chain, and a flow would open on the empty corner beside them: then all of them go beneath it. */
const MOST_ROWS_ABOVE = 4

type Links = Map<string, string[]>
const link = (links: Links, at: string, to: string) => { links.get(at)?.push(to) ?? links.set(at, [to]) }
const at = (links: Links, id: string): readonly string[] => links.get(id) ?? []

/** The lines that don't go round: two cards may each wait for something in the other, and a column has to be found for both. */
function forwardOnly(ids: readonly string[], edges: readonly FlowEdge[]): FlowEdge[] {
  const out = new Map<string, FlowEdge[]>()
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e])
  const state = new Map<string, 'open' | 'done'>()
  const forward: FlowEdge[] = []
  for (const start of ids) {
    if (state.has(start)) continue
    const path = [{ id: start, next: 0 }]
    state.set(start, 'open')
    while (path.length > 0) {
      const top = path[path.length - 1]!
      const edge = out.get(top.id)?.[top.next++]
      if (!edge) {
        state.set(top.id, 'done')
        path.pop()
      } else if (state.get(edge.to) !== 'open') {
        forward.push(edge)
        if (!state.has(edge.to)) {
          state.set(edge.to, 'open')
          path.push({ id: edge.to, next: 0 })
        }
      }
    }
  }
  return forward
}

/** The longest path to each, by the lines that lead to it. */
function depths(ids: readonly string[], into: Links, outOf: Links): Map<string, number> {
  const depth = new Map(ids.map(id => [id, 0]))
  const waiting = new Map(ids.map(id => [id, at(into, id).length]))
  const ready = ids.filter(id => waiting.get(id) === 0)
  for (let id = ready.pop(); id !== undefined; id = ready.pop()) {
    for (const to of at(outOf, id)) {
      depth.set(to, Math.max(depth.get(to)!, depth.get(id)! + 1))
      waiting.set(to, waiting.get(to)! - 1)
      if (waiting.get(to) === 0) ready.push(to)
    }
  }
  return depth
}

/** The rows of each column already taken, and the nearest free one to where something would go. */
function rowsTaken(beneath: boolean) {
  const taken = new Map<number, Set<number>>()
  return {
    take: (col: number, row: number) => { taken.get(col)?.add(row) ?? taken.set(col, new Set([row])) },
    nearest: (col: number, wish: number): number => {
      const used = taken.get(col)
      const want = beneath ? Math.max(0, wish) : wish
      if (!used?.has(want)) return want
      // Away from the middle first, so the chain keeps its room.
      const away = want < 0 ? -1 : 1
      for (let step = 1; ; step++) {
        if (!used.has(want + step * away)) return want + step * away
        if (!beneath && !used.has(want - step * away)) return want - step * away
      }
    },
  }
}

const saysSomething = (f: CardFlow | undefined) => !!f && (f.cards.length > 0 || f.elsewhere.length > 0 || f.unseen > 0 || f.holdsUp.length > 0 || f.holdsUpUnseen > 0)

/** The cards with a link, here, elsewhere or out of sight; and the rest, which a flow has nothing to say of (RD8c). Each in the order given. */
export function splitLinked(cards: readonly RoadmapCard[]): { linked: RoadmapCard[]; alone: RoadmapCard[] } {
  const waitedFor = new Set(cards.flatMap(c => c.flow?.cards.map(w => w.id) ?? []))
  const isLinked = (c: RoadmapCard) => waitedFor.has(c.id) || saysSomething(c.flow)
  return { linked: cards.filter(isLinked), alone: cards.filter(c => !isLinked(c)) }
}

/** `ends`: whether they lead to a milestone; No milestone has no end. */
export function layoutFlow(cards: readonly RoadmapCard[], ends = true): FlowLayout {
  const nodes = new Map<string, FlowNode>()
  const edges: FlowEdge[] = []
  const connect = (from: string, to: string, { links, count }: LinksBetween) => edges.push({ from, to, via: [], links, count, back: false })
  for (const card of cards) nodes.set(card.id, { id: card.id, kind: 'card', card, col: 0, row: 0 })
  for (const { id, flow } of cards) {
    if (!flow) continue
    for (const other of flow.cards) if (nodes.has(other.id)) connect(other.id, id, other)
    for (const { links, count, ...task } of flow.elsewhere) {
      const there = `elsewhere:${task.id}`
      if (!nodes.has(there)) nodes.set(there, { id: there, kind: 'elsewhere', task, col: 0, row: 0 })
      connect(there, id, { links, count })
    }
    if (flow.unseen > 0) {
      const unseen = `unseen:${id}`
      nodes.set(unseen, { id: unseen, kind: 'unseen', count: flow.unseen, col: 0, row: 0 })
      connect(unseen, id, { links: [], count: 0 })
    }
  }
  // Every flow is laid out to its milestone; one that has none is drawn without it.
  nodes.set(MILESTONE_NODE, { id: MILESTONE_NODE, kind: 'milestone', col: 0, row: 0 })
  const ids = [...nodes.keys()]
  const forward = forwardOnly(ids, edges), onward = new Set(forward)
  for (const e of edges) e.back = !onward.has(e)
  // What nothing waits on is what the milestone itself waits on.
  const waitedOn = new Set(forward.map(e => e.from))
  for (const { id } of cards) {
    if (waitedOn.has(id)) continue
    const edge: FlowEdge = { from: id, to: MILESTONE_NODE, via: [], links: [], count: 0, back: false }
    edges.push(edge)
    forward.push(edge)
  }

  const into: Links = new Map(), outOf: Links = new Map()
  for (const e of forward) {
    link(into, e.to, e.from)
    link(outOf, e.from, e.to)
  }
  const depth = depths(ids, into, outOf)
  const node = (id: string) => nodes.get(id)!
  for (const id of ids) node(id).col = depth.get(id)!
  // A start goes right before the first that waits on it, so its line is short.
  for (const id of ids) if (at(into, id).length === 0 && at(outOf, id).length > 0) node(id).col = Math.min(...at(outOf, id).map(to => depth.get(to)!)) - 1

  const chain = [MILESTONE_NODE]
  for (let before = at(into, MILESTONE_NODE); before.length > 0; before = at(into, chain[0]!)) {
    // The one with the longest path behind it; between equals, one that is in the milestone.
    chain.unshift(before.reduce((best, id) => {
      const longer = depth.get(id)! - depth.get(best)!
      return longer > 0 || (longer === 0 && node(best).kind !== 'card' && node(id).kind === 'card') ? id : best
    }))
  }
  placeRows({ chain, forward, node, ids, beneath: false })
  if (Math.min(...ids.map(id => node(id).row)) < -MOST_ROWS_ABOVE) placeRows({ chain, forward, node, ids, beneath: true })

  const drawn = (id: string) => ends || id !== MILESTONE_NODE
  const list = ids.filter(drawn).map(node).sort((a, b) => a.col - b.col || a.row - b.row), lines = edges.filter(e => drawn(e.to))
  const slots = [...list, ...lines.flatMap(e => e.via)]
  return {
    nodes: list, edges: lines, chain: chain.filter(drawn), dense: lines.length > MANY_LINES || crossings(node, lines.filter(e => !e.back)) > MANY_CROSSINGS,
    under: [], cols: Math.max(0, ...slots.map(s => s.col)) + 1, rows: { min: Math.min(0, ...slots.map(s => s.row)), max: Math.max(0, ...slots.map(s => s.row)) },
  }
}

/** The chain on the middle row; the rest, and the lines that pass a column, as near to what they join as a free row allows. */
function placeRows({ chain, forward, node, ids, beneath }: { chain: string[]; forward: FlowEdge[]; node: (id: string) => FlowNode; ids: string[]; beneath: boolean }) {
  const { take, nearest } = rowsTaken(beneath)
  const placed = new Set<FlowNode | Slot>()
  const put = (slot: FlowNode | Slot, row: number) => {
    slot.row = row
    take(slot.col, row)
    placed.add(slot)
  }
  for (const e of forward) {
    const from = node(e.from).col
    e.via = Array.from({ length: node(e.to).col - from - 1 }, (_, n) => ({ col: from + 1 + n, row: 0 }))
  }
  const follows = new Map(chain.slice(1).map((id, n) => [chain[n]!, id]))
  for (const id of chain) put(node(id), 0)
  for (const e of forward) if (follows.get(e.from) === e.to) for (const slot of e.via) put(slot, 0)

  const inLines = new Map<string, FlowEdge[]>(), outLines = new Map<string, FlowEdge[]>()
  for (const e of forward) {
    inLines.get(e.to)?.push(e) ?? inLines.set(e.to, [e])
    outLines.get(e.from)?.push(e) ?? outLines.set(e.from, [e])
  }
  type Job = { slot: FlowNode | Slot; beside: () => (FlowNode | Slot)[]; /** What something leads to first, then the lines passing, then the starts, which can go anywhere. */ rank: number }
  const jobs: Job[] = [
    ...ids.map(node).filter(n => !placed.has(n)).map((n): Job => {
      const before = inLines.get(n.id) ?? [], after = outLines.get(n.id) ?? []
      return { slot: n, rank: before.length > 0 ? 0 : 2, beside: () => [...before.map(e => e.via.at(-1) ?? node(e.from)), ...after.map(e => e.via[0] ?? node(e.to))] }
    }),
    ...forward.flatMap(e => e.via.map((slot, n): Job => ({ slot, rank: 1, beside: () => {
      const before = e.via[n - 1] ?? node(e.from)
      return [placed.has(before) ? before : node(e.to)]
    } }))).filter(j => !placed.has(j.slot)),
  ].sort((a, b) => a.slot.col - b.slot.col || a.rank - b.rank)
  for (const { slot, beside } of jobs) {
    const near = beside().filter(s => placed.has(s))
    const want = near.length > 0 ? Math.round(near.reduce((sum, s) => sum + s.row, 0) / near.length) : 0
    put(slot, nearest(slot.col, want))
  }
}

/** How many pairs of lines cross, each taken as straight. */
function crossings(node: (id: string) => FlowNode, edges: readonly FlowEdge[]): number {
  const rowAt = (from: FlowNode, to: FlowNode, col: number) => from.row + ((to.row - from.row) * (col - from.col)) / (to.col - from.col)
  let count = 0
  edges.forEach((a, n) => {
    for (const b of edges.slice(n + 1)) {
      if (a.from === b.from || a.to === b.to || a.from === b.to || a.to === b.from) continue
      const [a1, a2, b1, b2] = [node(a.from), node(a.to), node(b.from), node(b.to)]
      const left = Math.max(a1.col, b1.col), right = Math.min(a2.col, b2.col)
      if (left >= right) continue
      if (Math.sign(rowAt(a1, a2, left) - rowAt(b1, b2, left)) * Math.sign(rowAt(a1, a2, right) - rowAt(b1, b2, right)) < 0) count++
    }
  })
  return count
}

/** A card, everything it waits for and everything that waits for it, however far. One in an open group goes the way its group does. */
export function litBy(layout: FlowLayout, id: string): Set<string> {
  const into: Links = new Map(), outOf: Links = new Map()
  for (const e of layout.edges) {
    link(into, e.to, e.from)
    link(outOf, e.from, e.to)
  }
  const home = layout.under.find(n => n.kind === 'group' && n.cards.some(c => c.id === id))
  const from = home?.id ?? id, lit = new Set([from])
  for (const links of [into, outOf]) {
    const met = new Set([from])
    for (const one of met) for (const next of at(links, one)) met.add(next)
    for (const one of met) lit.add(one)
  }
  return lit.add(id)
}
