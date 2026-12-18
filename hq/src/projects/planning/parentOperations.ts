/**
 * A task's subtasks, changed from the parent's side (tasks.md T7, T10; access.md A15, A16). From the subtask's own side
 * its parent is set and cleared with the rest of its plan (`planOperations.ts`).
 */
import { HttpError } from 'wasp/server'
import { NOTHING_CHANGED } from '../membership'
import { projectOfTaskOrNull } from '../resourceEntitlement'
import { mayPlanInProject, requireMayPlanTask, requireMayPlan, requireSeesTask, seesTasks } from '../taskAccess'
import { personActor } from '../taskActivity'
import { checkedParent, setParent, takeOffParent } from './parent'
import { subtasksOutOfSight, userOf } from './subtasks'

type Ctx = { user?: { id: string } | null }

/** The most tasks put under another at once. */
export const SUBTASKS_AT_ONCE = 100
const NOT_A_SUBTASK = `It is not a subtask of this task: it may have been taken off already. ${NOTHING_CHANGED}`

export type AddSubtasksArgs = { taskId: string; subtaskIds: string[] }

/**
 * Puts tasks under this one, all of them or none. Each is a change to that task, so it takes who plans its project; of
 * this one they need only see it. One that has a parent moves here from it.
 */
export const addSubtasks = async ({ taskId, subtaskIds }: AddSubtasksArgs, context: Ctx): Promise<{ added: number }> => {
  const me = userOf(context)
  await requireSeesTask(taskId, me)
  if (!Array.isArray(subtaskIds) || subtaskIds.length === 0) throw new HttpError(400, `Name the tasks to add. ${NOTHING_CHANGED}`)
  if (subtaskIds.length > SUBTASKS_AT_ONCE) throw new HttpError(400, `At most ${SUBTASKS_AT_ONCE} tasks at once. ${NOTHING_CHANGED}`)
  const ids = [...new Set(subtaskIds)]
  for (const id of ids) await requireMayPlanTask(id, me, 'Adding this as a subtask')
  const parentId = await checkedParent(taskId, projectId => seesTasks(projectId, me), { taskIds: ids })
  return { added: await setParent(ids, parentId!, personActor(me), me) }
}

/** One subtask they see, or everything one person, or agents, put here that they can't (`AddedBy.addedBy`). */
export type TakeOffSubtaskArgs = { taskId: string; subtaskId?: string; addedBy?: string }

/** Takes a subtask off this task: for who plans either side. It stays as it is in its project, under nothing. */
export const takeOffSubtask = async ({ taskId, subtaskId, addedBy }: TakeOffSubtaskArgs, context: Ctx): Promise<{ taken: number }> => {
  const me = userOf(context)
  const projectId = await requireSeesTask(taskId, me)
  if ((typeof subtaskId === 'string') === (typeof addedBy === 'string')) throw new HttpError(400, `Name a subtask, or who added those you can't see. ${NOTHING_CHANGED}`)
  if (subtaskId !== undefined) {
    const theirs = await projectOfTaskOrNull(subtaskId)
    if (theirs === null || !(await seesTasks(theirs, me))) throw new HttpError(404, `Task not found. ${NOTHING_CHANGED}`)
    if (!(await mayPlanInProject(theirs, me))) await requireMayPlan(projectId, me, 'Taking a subtask off this task', 'Task not found')
  } else {
    await requireMayPlan(projectId, me, 'Taking a subtask off this task', 'Task not found')
  }
  const taken = await takeOffParent(taskId, subtaskId !== undefined ? [subtaskId] : (await subtasksOutOfSight(taskId, me)).find(a => a.addedBy === addedBy)?.taskIds ?? [], personActor(me))
  if (taken === 0) throw new HttpError(409, NOT_A_SUBTASK)
  return { taken }
}
