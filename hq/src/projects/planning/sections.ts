/**
 * What is in a milestone, as one reader sees it (roadmap.md RD2 to RD5): its cards, and how far it is. Pure, beside
 * `progress.ts`. Someone who sees the milestone's own project is told the whole of it, and how much they can't see;
 * anyone else, and one project looking at another's milestone, their own part and nothing of the rest.
 */
import { beneath, countOf, isPlanned, milestoneOf, unseenOf, upward, type Count, type Plan, type PlanMilestone, type PlanTask, type Sees } from './progress'

export type Section = {
  milestone: PlanMilestone
  /** Whether the reader sees the milestone's project: else it is its name and date, with nothing to open. */
  opens: boolean
  /** Whether the count is everything in it, or the reader's (or the project's) own part. */
  whole: boolean
  /** One thing each: what is beneath another of them is in that one's count. Done ones last. */
  cards: PlanTask[]
  count: Count
  /** How many of the count are out of sight; of a part, none is said. */
  unseen: number
}

/** The plan's tasks by the milestone each is due for, gathered once for many sections. */
export function byMilestone(plan: Plan): Map<string, PlanTask[]> {
  const out = new Map<string, PlanTask[]>()
  for (const t of plan.tasks.values()) {
    const id = isPlanned(t) ? milestoneOf(plan, t.id)?.milestone.id : undefined
    if (id === undefined) continue
    const beside = out.get(id)
    if (beside) beside.push(t)
    else out.set(id, [t])
  }
  return out
}

const NEVER = Number.POSITIVE_INFINITY
/** Open ones first, the soonest due before the rest; the plan's own order between equals. */
const byDue = (a: PlanTask, b: PlanTask) =>
  Number(a.state === 'DONE') - Number(b.state === 'DONE') || Math.sign((a.due?.getTime() ?? NEVER) - (b.due?.getTime() ?? NEVER)) || 0

/** `inIt`: everything due for the milestone. `only`: the one project looked at; none, all the reader sees. */
export function sectionOf(plan: Plan, milestone: PlanMilestone, inIt: readonly PlanTask[], sees: Sees, only?: string): Section {
  const opens = sees.has(milestone.projectId)
  const whole = opens && (only === undefined || only === milestone.projectId)
  const mine = inIt.filter(t => sees.has(t.projectId) && (whole || only === undefined || t.projectId === only))
  const mineIds = new Set(mine.map(t => t.id))
  const cards = mine.filter(t => !upward(plan, t.id).slice(1).some(above => mineIds.has(above.id))).sort(byDue)
  if (whole) return { milestone, opens, whole, cards, count: countOf(inIt), unseen: unseenOf(inIt, sees) }
  // Their part is their cards, and what is beneath those that is due for this milestone too.
  const part = new Set(cards.flatMap(t => [t.id, ...beneath(plan, t.id).map(x => x.id)]))
  return { milestone, opens, whole, cards, count: countOf(inIt.filter(t => part.has(t.id))), unseen: 0 }
}
