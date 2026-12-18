/**
 * Changing milestones (roadmap.md RD7, RD10, RD11; access.md A15, A16): for who plans the milestone's project. Putting a
 * task on one is a change to the task, for who plans its project (`planOperations.ts`, and here several at once); taking it
 * off is either side's.
 */
import { HttpError } from 'wasp/server'
import type { Milestone } from 'wasp/entities'
import { NOTHING_CHANGED } from '../membership'
import { requireMayPlan, requireMayPlanTask, seesTasks } from '../taskAccess'
import { personActor } from '../taskActivity'
import { projectOfTaskOrNull } from '../resourceEntitlement'
import { milestoneOutOfSight } from './milestoneReads'
import {
  checkedMilestone, createMilestone as create, deleteMilestone as remove, MILESTONE_NOT_FOUND, projectOfMilestone, putOnMilestone, releaseMilestone as release, reopenMilestone as reopen,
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
  return update({ milestoneId, name, date, description }, personActor(me), { userId: me })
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

/** The most tasks put on a milestone at once. */
export const TASKS_AT_ONCE = 100
export type AddToMilestoneArgs = { milestoneId: string; taskIds: string[] }

/**
 * Puts tasks that are there already on this milestone, all of them or none (RD10b). Each is a change to that task, so it
 * takes who plans its project; of the milestone's they need only see it (access.md A15). Released, or in a closed
 * project, it takes none.
 */
export const addToMilestone = async ({ milestoneId, taskIds }: AddToMilestoneArgs, context: Ctx): Promise<{ added: number }> => {
  const me = userOf(context)
  // Asked first, so one they can't see is as one that isn't there whatever they name to put on it.
  const onto = await checkedMilestone(typeof milestoneId === 'string' ? milestoneId : '', projectId => seesTasks(projectId, me))
  if (!Array.isArray(taskIds) || taskIds.length === 0) throw new HttpError(400, `Name the tasks to add. ${NOTHING_CHANGED}`)
  if (taskIds.length > TASKS_AT_ONCE) throw new HttpError(400, `At most ${TASKS_AT_ONCE} tasks at once. ${NOTHING_CHANGED}`)
  const ids = [...new Set(taskIds)]
  for (const id of ids) await requireMayPlanTask(id, me, 'Putting this on a milestone')
  return { added: await putOnMilestone(onto!, ids, personActor(me), me) }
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
