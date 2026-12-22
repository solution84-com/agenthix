/**
 * Deleting a task by someone who plans and doesn't see the work (access.md A4a, AS13): only one that has never run, has
 * nothing waiting to run, has no conversation and no comment they can't read, since deleting erases those. Looked at under the task's row lock, which
 * every start of a run writes, so a run that starts at the same moment either stops the deletion or finds no task.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { leaveRoomsNoLongerAllowed } from '../server/roomAccess'
import { NOTHING_CHANGED } from './membership'
import { OPEN_COMMENTS } from './taskWire'
import { deletedTaskNotices } from '../notifications/taskNotices'
import { atOnce } from './planning/atOnce'

const HAS_WORK = `This task has run or been talked about, so deleting it needs the Member or Admin role in this project. You can archive it. ${NOTHING_CHANGED}`

async function hasWork(tx: Prisma.TransactionClient, taskId: string): Promise<boolean> {
  const task = await tx.task.findUniqueOrThrow({
    where: { id: taskId },
    select: { runCount: true, runId: true, runState: true, lastWorkedAt: true, scheduleNextDueAt: true, _count: { select: { branches: true } } },
  })
  if (task.runCount > 0 || task.runId !== null || task.runState !== 'RUN_NONE' || task.lastWorkedAt !== null || task.scheduleNextDueAt !== null || task._count.branches > 0) return true
  const [sessions, results, conversations, closedComments] = await Promise.all([
    tx.agentSession.count({ where: { taskId } }), tx.runResult.count({ where: { taskId } }), tx.conversation.count({ where: { taskId } }),
    tx.taskComment.count({ where: { taskId, NOT: OPEN_COMMENTS } }),
  ])
  return sessions + results + conversations + closedComments > 0
}

export async function deletePlannedTask(taskId: string): Promise<{ id: string }> {
  const gone = await atOnce(() => prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ${taskId} FOR UPDATE`
    if (await hasWork(tx, taskId)) throw new HttpError(403, HAS_WORK)
    return tx.task.delete({ where: { id: taskId }, select: { id: true, number: true, project: { select: { key: true } } } })
  }), 'Task not found')
  await deletedTaskNotices(gone.id, `${gone.project.key}-${gone.number}`)
  triggerSnapshotPush()
  void leaveRoomsNoLongerAllowed()
  return { id: gone.id }
}
