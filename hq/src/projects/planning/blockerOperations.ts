/** What a task waits on, read by whoever sees the task and changed by who plans it (tasks.md T3; access.md A14, A15). */
import { HttpError } from 'wasp/server'
import { NOTHING_CHANGED } from '../membership'
import { projectOfTaskOrNull } from '../resourceEntitlement'
import { requireMayPlanTask, requireSeesTask, seesTasks } from '../taskAccess'
import { personActor } from '../taskActivity'
import { BLOCKER_NOT_FOUND, blockersOutOfSight, changeBlockers, checkedBlocker, readBlockers, type TaskBlockers } from './blockers'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export const getTaskBlockers = async ({ taskId }: { taskId: string }, context: Ctx): Promise<TaskBlockers> => {
  const me = userOf(context)
  await requireSeesTask(taskId, me)
  return readBlockers(taskId, me)
}

export const addTaskBlocker = async ({ taskId, blockedById }: { taskId: string; blockedById: string }, context: Ctx): Promise<TaskBlockers> => {
  const me = userOf(context)
  await requireMayPlanTask(taskId, me, 'Changing what this task waits on')
  await changeBlockers(taskId, { add: [await checkedBlocker(blockedById, projectId => seesTasks(projectId, me))] }, personActor(me))
  return readBlockers(taskId, me)
}

/** One they see, or all of those they can't. */
export type RemoveTaskBlockerArgs = { taskId: string; blockedById?: string; outOfSight?: true }

export const removeTaskBlocker = async ({ taskId, blockedById, outOfSight }: RemoveTaskBlockerArgs, context: Ctx): Promise<TaskBlockers> => {
  const me = userOf(context)
  await requireMayPlanTask(taskId, me, 'Changing what this task waits on')
  if ((typeof blockedById === 'string') === (outOfSight === true)) throw new HttpError(400, `Name the task it waited on, or those you can't see. ${NOTHING_CHANGED}`)
  if (blockedById !== undefined) {
    const theirs = await projectOfTaskOrNull(blockedById)
    if (theirs === null || !(await seesTasks(theirs, me))) throw new HttpError(404, BLOCKER_NOT_FOUND)
  }
  await changeBlockers(taskId, { remove: blockedById !== undefined ? [blockedById] : await blockersOutOfSight(taskId, me) }, personActor(me))
  return readBlockers(taskId, me)
}
