/**
 * Changing milestones (roadmap.md RD7, RD10, RD11; access.md A15, A16): for who plans the milestone's project. Putting a
 * task on one is a change to the task, for who plans its project (`planOperations.ts`); taking it off is either side's.
 */
import { HttpError } from 'wasp/server'
import type { Milestone } from 'wasp/entities'
import { NOTHING_CHANGED } from '../membership'
import { requireMayPlan, seesTasks } from '../taskAccess'
import { personActor } from '../taskActivity'
import { projectOfTaskOrNull } from '../resourceEntitlement'
import { milestoneOutOfSight } from './milestoneReads'
import {
  createMilestone as create, deleteMilestone as remove, MILESTONE_NOT_FOUND, projectOfMilestone, releaseMilestone as release, reopenMilestone as reopen,
  takeOffMilestone as takeOff, updateMilestone as update, type MilestoneFields,
} from './milestones'
import { userOf } from './subtasks'

type Ctx = { user?: { id: string } | null }

async function plannerOf(milestoneId: string, context: Ctx, what: string): Promise<string> {
  const me = userOf(context)
  await requireMayPlan(await projectOfMilestone(milestoneId), me, what, MILESTONE_NOT_FOUND)
  return me
}

export const createMilestone = async ({ projectId, name, date, description }: { projectId: string } & MilestoneFields, context: Ctx): Promise<Milestone> => {
  const me = userOf(context)
  await requireMayPlan(projectId, me, 'Adding a milestone to this project')
  return create({ projectId, name, date, description }, personActor(me))
}

export const updateMilestone = async ({ milestoneId, name, date, description }: { milestoneId: string } & Partial<MilestoneFields>, context: Ctx): Promise<Milestone> => {
  const me = await plannerOf(milestoneId, context, 'Changing this milestone')
  return update({ milestoneId, name, date, description }, personActor(me))
}

export const deleteMilestone = async ({ milestoneId }: { milestoneId: string }, context: Ctx): Promise<void> => {
  await plannerOf(milestoneId, context, 'Deleting this milestone')
  await remove(milestoneId)
}

export const releaseMilestone = async ({ milestoneId }: { milestoneId: string }, context: Ctx): Promise<Milestone> => {
  const me = await plannerOf(milestoneId, context, 'Releasing this milestone')
  return release(milestoneId, me, personActor(me))
}

export const reopenMilestone = async ({ milestoneId }: { milestoneId: string }, context: Ctx): Promise<Milestone> => {
  return reopen(milestoneId, personActor(await plannerOf(milestoneId, context, 'Reopening this milestone')))
}

/** One task they see, or everything one person, or agents, put on it that they can't (`AddedBy.addedBy`). */
export type TakeOffMilestoneArgs = { milestoneId: string; taskId?: string; addedBy?: string }

export const takeOffMilestone = async ({ milestoneId, taskId, addedBy }: TakeOffMilestoneArgs, context: Ctx): Promise<{ taken: number }> => {
  const me = await plannerOf(milestoneId, context, 'Taking a task off this milestone')
  if ((typeof taskId === 'string') === (typeof addedBy === 'string')) throw new HttpError(400, `Name a task, or who added those you can't see. ${NOTHING_CHANGED}`)
  if (taskId !== undefined) {
    const projectId = await projectOfTaskOrNull(taskId)
    if (projectId === null || !(await seesTasks(projectId, me))) throw new HttpError(404, `Task not found. ${NOTHING_CHANGED}`)
  }
  const ids = taskId !== undefined ? [taskId] : (await milestoneOutOfSight(milestoneId, me)).find(a => a.addedBy === addedBy)?.taskIds ?? []
  const taken = await takeOff(milestoneId, ids, personActor(me))
  if (taken === 0) throw new HttpError(409, `It is not on this milestone itself: it may take it from what it is under, or have been taken off already. ${NOTHING_CHANGED}`)
  return { taken }
}
