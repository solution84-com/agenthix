/**
 * The list the roadmap's Ungrouped tasks opens under No milestone (roadmap.md RD4a): the tasks with no milestone that are in no
 * epic or initiative, of one project or of every one the person sees, by the roadmap's own rule of which those are.
 */
import { HttpError } from 'wasp/server'
import type { TaskPointer } from '@agenthix/core'
import { planCards, type PlanCard } from './planCards'
import { readPlanOf, readPlanOfNone } from './planRead'
import { parentOf, parentsOf } from './pointers'
import { milestoneTotal, type MilestoneTotal } from './progress'
import { chosenHere, lookOf } from './roadmapRead'
import { topsOf } from './rowDates'
import { inNone, inOrder } from './sections'
import { userOf } from './subtasks'

export type UngroupedTask = PlanCard & { /** What it is under, as the reader is shown it. */ parent: TaskPointer | null }
export type NoMilestoneTasks = {
  /** The top one of each, open ones first: at most as many as were asked for. */
  ungrouped: UngroupedTask[]
  /** How many more there are to ask for. */
  left: number
  /** The same numbers as the roadmap's card for them. */
  ungroupedTasks: MilestoneTotal
  /** The epics and initiatives with no milestone, offered first as a parent. */
  cards: PlanCard[]
}
/** `from`: as the roadmap has it. `limit`: how many to list. */
export type NoMilestoneArgs = { projectId?: string | null; from?: string[]; limit?: number }

export const LISTED_AT_FIRST = 100

export const getNoMilestoneTasks = async (args: NoMilestoneArgs | void, context: { user?: { id: string } | null }): Promise<NoMilestoneTasks> => {
  const me = userOf(context)
  const { projectId, from, limit = LISTED_AT_FIRST } = args ?? {}
  if (!Number.isSafeInteger(limit) || limit < 1) throw new HttpError(400, 'limit is how many to list')
  const look = await lookOf({ projectId, from }, context), whose = chosenHere(look)
  const above = await readPlanOfNone([...whose])
  const { cards, ungrouped } = inNone(above, whose)
  const tops = topsOf(ungrouped).sort(inOrder()), shown = tops.slice(0, limit)
  // With what is beneath each, for how far it is.
  const listed = [...shown, ...cards]
  const [read, parents] = await Promise.all([
    readPlanOf(listed.map(t => t.id)).then(plan => planCards(plan, listed.map(t => t.id), look.reader)), parentsOf(shown, me),
  ])
  return {
    ungrouped: shown.flatMap((t) => { const card = read.get(t.id); return card ? [{ ...card, parent: parentOf(t, parents) }] : [] }),
    left: tops.length - shown.length, ungroupedTasks: milestoneTotal(above, ungrouped),
    cards: cards.flatMap(t => read.get(t.id) ?? []),
  }
}
