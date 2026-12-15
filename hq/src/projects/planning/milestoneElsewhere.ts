/**
 * A milestone opened by its address (roadmap.md RD10a): for who sees a task due for it and not its project. Its name, its
 * date, whether it is released, its total, the tasks they see and how many they can't: built field by field, so nothing
 * else of it is said. Once the last task they see leaves it, it answers as one that isn't there.
 */
import { HttpError, prisma } from 'wasp/server'
import { milestoneAddress } from './milestoneAddress'
import { listedIn, type InMilestone } from './milestoneReads'
import { MILESTONE_NOT_FOUND } from './milestones'
import type { PlanCard } from './planCards'
import { milestonesDueFor, readPlanIn } from './planRead'
import { isPlanned, tasksIn, type MilestoneTotal } from './progress'
import { milestoneNamed } from './roadmapRead'
import { sectionOf } from './sections'
import { readerOf, userOf } from './subtasks'

/** `opensAs`: the key of one whose project the reader sees after all, as when a link is passed on: it has a page of its own. */
export type MilestoneElsewhere =
  | { opensAs: string }
  | { opensAs: null; name: string; date: string | null; released: boolean; total: MilestoneTotal; unseen: number; tasks: InMilestone<PlanCard>; ungroupedTasks: MilestoneTotal }

export const getMilestoneElsewhere = async (args: { address: string } | undefined, context: { user?: { id: string } | null }): Promise<MilestoneElsewhere> => {
  const reader = await readerOf(userOf(context))
  // Looked for only among those on their own roadmap.
  const told = await prisma.milestone.findMany({
    where: { OR: [{ projectId: { in: [...reader.sees] } }, { id: { in: await milestonesDueFor([...reader.sees]) } }] },
    select: { id: true, projectId: true, number: true, name: true, date: true, releasedAt: true },
  })
  const found = told.find(m => milestoneAddress(m.id) === args?.address)
  if (!found) throw new HttpError(404, MILESTONE_NOT_FOUND)
  const { key, name, date, released } = milestoneNamed(found, reader)
  if (key !== undefined) return { opensAs: key }
  const plan = await readPlanIn([found.id])
  const section = sectionOf(plan, found, tasksIn(plan, found.id).filter(isPlanned), reader.sees)
  return { opensAs: null, name, date, released, total: section.total, unseen: section.unseen, tasks: await listedIn(plan, section, reader, card => card), ungroupedTasks: section.ungrouped }
}
