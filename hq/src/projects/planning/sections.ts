/**
 * What is in a milestone, or in none, as one reader sees it (roadmap.md RD2 to RD5): how far a milestone is, the same for
 * everyone, how much of that they can't see, and the tasks they can. Pure, beside `progress.ts`.
 */
import type { TaskTypeKind } from '@agenthix/core'
import {
  fromAbove, isPlanned, milestoneOf, milestoneTotal, splitBy, unseenOf, type MilestoneTotal, type Plan, type PlanMilestone, type PlanTask, type Sees, type Split,
} from './progress'
import { topsOf } from './rowDates'

/** What the roadmap draws large, by what a type is and not its name. It decides nothing of what may be done with a task (adr-0233). */
export const CARD_KINDS = ['EPIC', 'INITIATIVE'] as const satisfies readonly TaskTypeKind[]
const isBig = (t: PlanTask) => (CARD_KINDS as readonly string[]).includes(t.kind)

export type Section = {
  milestone: PlanMilestone
  /** The top task of each thing in it, of any type: what is beneath another of them is in that one's count. In `inOrder`. */
  tops: PlanTask[]
  /** The epics and initiatives with none above them on this milestone (RD2a): its cards. In `inOrder`. */
  cards: PlanTask[]
  /** Those looked at that are no card and in none (RD4a): how many, how many are done, and how many are themselves due after it. */
  ungrouped: MilestoneTotal
  /** The top one of each of those: what a list of them has, with what is beneath one of them in its own count. In `inOrder`. */
  ungroupedTops: PlanTask[]
  total: MilestoneTotal
  /** The total as the one project looked at reads it; none where every project is. */
  split: Split | null
  /** How many of the total are out of the reader's sight. */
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
const textOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
/**
 * Open ones first, the soonest due before the rest. Those with no date, or the same one, stand as their project's own
 * list has them: the milestone's project first, then each other by itself, since places in two projects don't compare.
 */
export const inOrder = (home?: string) => (a: PlanTask, b: PlanTask) =>
  Number(a.state === 'DONE') - Number(b.state === 'DONE')
  || Math.sign((a.due?.getTime() ?? NEVER) - (b.due?.getTime() ?? NEVER)) || Number(b.projectId === home) - Number(a.projectId === home)
  || textOrder(a.projectId, b.projectId) || Number(a.rank === null) - Number(b.rank === null) || textOrder(a.rank ?? '', b.rank ?? '') || a.number - b.number

/** Which tasks are looked at: those out of it are as if they weren't there, so what is beneath one stands by itself. */
export type Looks = (t: PlanTask) => boolean

/** The topmost card so far for one milestone, or for none, and for each other met on the way up. */
type Tops = { due: string | undefined; card: PlanTask; others: Tops | null }
function topFor(tops: Tops | null, due: string | undefined): PlanTask | null {
  for (let t = tops; t; t = t.others) if (t.due === due) return t.card
  return null
}

/**
 * The card each task is in (RD2a): the topmost epic or initiative at or above it that is due for the same milestone, or like
 * it for none. Null where there is none, and the task is in no card. Under No milestone what was put away is gone,
 * since no release ever folds it. Asked of many tasks, it is made once: what it works out for one it keeps for the rest.
 */
export function cardsIn(plan: Plan, looks: Looks): (id: string) => PlanTask | null {
  const dueOf = (id: string) => milestoneOf(plan, id)?.milestone.id
  const tops = fromAbove<Tops>(plan, (t, above) => {
    if (!isBig(t) || !looks(t)) return above
    const due = dueOf(t.id)
    return (due === undefined ? t.archived : !isPlanned(t)) || topFor(above, due) ? above : { due, card: t, others: above }
  })
  return id => topFor(tops(id), dueOf(id))
}

/** What is looked at on a milestone: every task the reader sees or, in one project's roadmap, on another's milestone, that project's alone. */
export const looksOn = (milestoneProjectId: string, sees: Sees, only?: string): Looks =>
  t => sees.has(t.projectId) && (only === undefined || only === milestoneProjectId || t.projectId === only)

/** `inIt`: everything due for the milestone. `only`: the one project looked at; none, all the reader sees. */
export function sectionOf(plan: Plan, milestone: PlanMilestone, inIt: readonly PlanTask[], sees: Sees, only?: string): Section {
  const looks = looksOn(milestone.projectId, sees, only)
  const mine = inIt.filter(looks), mineIds = new Set(mine.map(t => t.id))
  const order = inOrder(milestone.projectId)
  const cardOf = cardsIn(plan, looks), inCard = new Map(mine.map(t => [t.id, cardOf(t.id)?.id]))
  const inMine = fromAbove<true>(plan, (t, above) => (mineIds.has(t.id) ? true : above))
  const ungrouped = mine.filter(t => inCard.get(t.id) === undefined)
  return {
    milestone,
    tops: mine.filter(t => t.parentId === null || !inMine(t.parentId)).sort(order),
    cards: mine.filter(t => inCard.get(t.id) === t.id).sort(order),
    ungrouped: milestoneTotal(plan, ungrouped), ungroupedTops: topsOf(ungrouped).sort(order),
    total: milestoneTotal(plan, inIt), split: only === undefined ? null : splitBy(inIt, only), unseen: unseenOf(inIt, sees),
  }
}

/** What is looked at on a milestone and is in no card of it (RD4a). */
export function ungroupedOn(plan: Plan, milestone: PlanMilestone, inIt: readonly PlanTask[], sees: Sees, only?: string): PlanTask[] {
  const looks = looksOn(milestone.projectId, sees, only), cardOf = cardsIn(plan, looks)
  return inIt.filter(t => looks(t) && cardOf(t.id) === null)
}

/** What has no milestone, of its own or from above, among these projects' tasks: its cards (RD2a), and what is in none of them. */
export function inNone(plan: Plan, projectIds: Sees): { cards: PlanTask[]; ungrouped: PlanTask[] } {
  const cardOf = cardsIn(plan, t => projectIds.has(t.projectId))
  const here = [...plan.tasks.values()].filter(t => projectIds.has(t.projectId) && !t.archived && milestoneOf(plan, t.id) === null)
  return { cards: here.filter(t => cardOf(t.id)?.id === t.id).sort(inOrder()), ungrouped: here.filter(t => cardOf(t.id) === null) }
}
