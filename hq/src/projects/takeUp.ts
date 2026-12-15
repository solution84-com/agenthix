/**
 * A task someone who can't see the work added becomes the member's who first takes it up: gives it an agent, runs it or
 * schedules it (access.md A10). Work is never done on behalf of a Viewer or a Planner, so its approvals go to that
 * member. Until then it is for who added it.
 */
import type { Prisma, TaskRunState } from '@prisma/client'
import { prisma } from 'wasp/server'
import { LOST_ACCESS_REASON, personMayWorkInProject } from './taskOnBehalfOf'

export type TakeUpTask = { projectId: string; onBehalfOfUserId: string; runState: TaskRunState; runStateReason: string | null }

/** The columns `takenUpBy` reads. */
export const TAKE_UP_SELECT = { projectId: true, onBehalfOfUserId: true, runState: true, runStateReason: true } as const

/**
 * What to write with the act that takes the task up: the member it is for now, or nothing when it is for someone who
 * works there already. One blocked because its person lost access stays so: a project admin chooses who it is for next
 * (adr-0089).
 */
export async function takenUpBy(task: TakeUpTask, userId: string): Promise<{ onBehalfOfUserId?: string }> {
  if (task.onBehalfOfUserId === userId) return {}
  if (task.runState === 'RUN_BLOCKED' && task.runStateReason === LOST_ACCESS_REASON) return {}
  if (await personMayWorkInProject(task.projectId, task.onBehalfOfUserId)) return {}
  return (await personMayWorkInProject(task.projectId, userId)) ? { onBehalfOfUserId: userId } : {}
}

/**
 * Writes `data` to each of these tasks that `still` holds for, with who takes it up where it needs someone: several
 * tasks started at once by one person. Returns how many it wrote.
 */
export async function writeTakenUp(
  tasks: Array<TakeUpTask & { id: string }>, userId: string, still: Prisma.TaskWhereInput, data: Prisma.TaskUpdateManyMutationInput,
): Promise<number> {
  const taken = new Set<string>()
  for (const t of tasks) if ((await takenUpBy(t, userId)).onBehalfOfUserId) taken.add(t.id)
  const write = (ids: string[], more: Prisma.TaskUpdateManyMutationInput = {}) =>
    prisma.task.updateMany({ where: { AND: [{ id: { in: ids } }, still] }, data: { ...data, ...more } })
  const [theirs, others] = await prisma.$transaction([
    write([...taken], { onBehalfOfUserId: userId }), write(tasks.filter(t => !taken.has(t.id)).map(t => t.id)),
  ])
  return theirs.count + others.count
}
