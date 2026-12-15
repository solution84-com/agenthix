/**
 * What has no links in a flow (roadmap.md RD8c, RD8d): a milestone's initiatives, its epics and its ungrouped tasks, each as
 * one under everything else, in the first column, with one line to the milestone. Pure, over a flow already laid out: opening
 * one moves no card beside or above it, so the rest is laid out once.
 */
import type { PlanCard } from './planCards'
import { GROUP_KINDS, layoutFlow, MILESTONE_NODE, type FlowEdge, type FlowLayout, type FlowNode, type GroupKind } from './flowLayout'
import type { RoadmapCard } from './roadmapTypes'

/** The most cards an open group has beside each other, each over a column. */
const WIDEST = 3
export const UNGROUPED_NODE = 'ungrouped'
export const groupId = (which: GroupKind) => `group:${which}`
const isOf = (which: GroupKind) => (c: Pick<PlanCard, 'type'>) => c.type.kind === which

/**
 * `linked`: the cards with links, laid out; null where there are none. `alone`: the rest, done ones last. One initiative, or
 * one epic, is drawn as itself. An open group grows to the right; where the flow is narrower, its milestone moves right for it.
 */
export function withGroups(linked: FlowLayout | null, alone: readonly RoadmapCard[], { ends, ungrouped, open }: { /** Whether they lead to a milestone. */ ends: boolean; ungrouped: boolean; open: (which: GroupKind) => boolean }): FlowLayout | null {
  const many = GROUP_KINDS.filter(which => alone.some(isOf(which)))
  if (many.length === 0 && !ungrouped) return linked
  const base = linked ?? layoutFlow([], ends), col = 0
  let row = linked ? base.rows.max + 1 : 0
  const under: FlowNode[] = many.map((which) => {
    const cards = alone.filter(isOf(which)), at = { col, row: row++ }
    return cards.length === 1 ? { ...at, id: cards[0]!.id, kind: 'card', card: cards[0]! }
      : { ...at, id: groupId(which), kind: 'group', which, cards, open: open(which), span: open(which) ? Math.min(WIDEST, cards.length) : 1 }
  })
  if (ungrouped) under.push({ id: UNGROUPED_NODE, kind: 'ungrouped', col, row: row++ })
  const lines = ends ? under.map((n): FlowEdge => ({ from: n.id, to: MILESTONE_NODE, via: [], links: [], count: 0, back: false, loose: true })) : []
  const across = Math.max(1, ...under.map(n => (n.kind === 'group' ? n.span : 1)))
  const end = base.nodes.filter(n => n.kind === 'milestone').map(n => ({ ...n, col: Math.max(n.col, across) }))
  return {
    ...base, under, edges: [...base.edges, ...lines], rows: { ...base.rows, max: row - 1 }, cols: Math.max(base.cols, across + end.length),
    // The keyboard comes to them after the cards they stand under, and to the milestone last.
    nodes: [...base.nodes.filter(n => n.kind !== 'milestone'), ...under, ...end],
  }
}
