import { HttpError, prisma } from 'wasp/server'
import { requireMayPlanTask } from './taskAccess'
import { plannedTask } from './taskWire'
import { refuseChangingRuns } from './workFields'
import { archiveTask as archiveTaskRecord, unarchiveTask as unarchiveTaskRecord } from './taskArchive'
import { personActor } from './taskActivity'

type Ctx = { user?: { id: string } | null }

/** A running task is stopped first, as the agents' delete and archive require: its run would go on with no task to report to. */
export async function refuseWhileRunning(taskId: string, what: string): Promise<void> {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { runState: true } })
  if (task?.runState === 'RUN_ACTIVE') {
    throw new HttpError(409, `Cannot ${what} a task that is currently running. Stop it first. Nothing was changed.`)
  }
}

export const archiveTask = async ({ taskId }: { taskId: string }, context: Ctx) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireMayPlanTask(taskId, context.user.id, 'Archiving this task')
  await refuseWhileRunning(taskId, 'archive')
  await refuseChangingRuns([taskId], { archived: true }, seesWork)
  const archived = await archiveTaskRecord(taskId, personActor(context.user.id))
  return seesWork ? archived : plannedTask(taskId)
}

/** Whoever may archive a task may bring it back. */
export const unarchiveTask = async ({ taskId }: { taskId: string }, context: Ctx) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireMayPlanTask(taskId, context.user.id, 'Unarchiving this task')
  await refuseChangingRuns([taskId], { archived: false }, seesWork)
  const back = await unarchiveTaskRecord(taskId, personActor(context.user.id))
  return seesWork ? back : plannedTask(taskId)
}
