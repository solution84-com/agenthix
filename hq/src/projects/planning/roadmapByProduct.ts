/**
 * The roadmap grouped by product: a card sits under each product its topmost epic or initiative names itself, never
 * one under or above it, and *No product* holds the rest, with every milestone that has no card. A card naming two
 * products is in both; nothing adds one group to another, and each milestone's total is its own whatever the group.
 */
import type { CardRead, ProductRef } from './planCards'
import type { MilestoneTotal, PlanTask } from './progress'
import type { NoneShown, RoadmapGroup, RoadmapSection, ShownCards } from './roadmapTypes'
import type { Section } from './sections'

type Raw<M> = { m: M; section: Section }

export type ByProductRead<M> = {
  sections: readonly Raw<M>[]
  /** The cards with no milestone. */
  none: readonly PlanTask[]
  /** How many with no milestone are in none of those: they name no card's product, so they are under No product alone. */
  ungrouped: MilestoneTotal
  /** How far these cards and so many beside them are. */
  totalOfNone: (cards: readonly PlanTask[], ungrouped: MilestoneTotal) => MilestoneTotal
  cards: ReadonlyMap<string, CardRead>
  /** Every product, as its tree draws it. */
  order: readonly string[]
}

export const NO_TASKS: MilestoneTotal = { done: 0, total: 0, atRisk: 0 }

export function groupsByProduct<M>(
  read: ByProductRead<M>, shownOf: (tasks: readonly PlanTask[]) => ShownCards, wireOf: (s: Raw<M>, shown: ShownCards) => RoadmapSection,
): RoadmapGroup[] {
  const productsOf = (t: PlanTask): readonly ProductRef[] => read.cards.get(t.id)?.card.products ?? []
  const named = new Map<string, ProductRef>()
  for (const t of [...read.sections.flatMap(s => s.section.cards), ...read.none]) for (const p of productsOf(t)) named.set(p.id, p)
  const place = (id: string) => { const at = read.order.indexOf(id); return at === -1 ? Number.MAX_SAFE_INTEGER : at }
  const products = [...named.values()].sort((a, b) => place(a.id) - place(b.id) || a.name.localeCompare(b.name))

  const groupOf = (which: (t: PlanTask) => boolean, keepEmpty: (s: Raw<M>) => boolean, ungrouped = NO_TASKS): { sections: RoadmapSection[]; none: NoneShown | null } => {
    const sections = read.sections.flatMap((s) => {
      const shown = shownOf(s.section.cards.filter(which))
      return shown.cards.length > 0 || keepEmpty(s) ? [wireOf(s, shown)] : []
    })
    const mine = read.none.filter(which), none = shownOf(mine)
    // No milestone is no one thing, as a milestone is: its total here is of what the group has of it.
    return { sections, none: none.cards.length > 0 || ungrouped.total > 0 ? { ...none, ungrouped, total: read.totalOfNone(mine, ungrouped) } : null }
  }
  const groups: RoadmapGroup[] = products.map(product => ({
    kind: 'product', product, ...groupOf(t => productsOf(t).some(p => p.id === product.id), () => false),
  }))
  const rest = groupOf(t => productsOf(t).length === 0, s => s.section.cards.length === 0, read.ungrouped)
  groups.push({ kind: 'noProduct', ...rest })
  return groups.filter(g => g.sections.length > 0 || g.none !== null)
}
