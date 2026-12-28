/**
 * Choosing a task's owner (Home and Questions spec, O4, O7; adr-0248). Any member may, and it starts nothing. Whoever is chosen by
 * somebody else has not agreed to anything of theirs being used: a start that nobody made themselves would run with
 * their access, so it is held (`agents/taskSlotClaim.ts`, `dispatchService.ts`) until they have read the task. Only they
 * clear that: another member's Review of what it says does not.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { startedForAPerson } from '../../agents/agentLineOrder'
import { LOST_ACCESS_REASON } from '../../agents/taskExecutionReasons'
import { notifyProjectBoards } from '../boardNotify'
import { withExecutionState } from '../executionState'
import { triggerSnapshotPush } from '../../server/dashboard/debouncedPush'
import { markTaskNotificationsHandled } from '../../notifications/handled'
import { recordTaskActivity, type TaskActor, type TaskActivityEntry } from '../taskActivity'
import { WAITING_START } from '../taskQueueing'
import { requireTaskAccess } from '../resourceEntitlement'
import { personMayWorkInProject } from '../taskOnBehalfOf'
import { goOnOnceRead } from '../taskWords'

export const OWNER_CHANGED_MEANWHILE = 'Someone else has changed this task’s owner meanwhile. Nothing was changed.'

/** Whom it is for now, written over whoever it was for: unread, unless they chose it themselves. */
export const ownedBy = (userId: string, chosenBy: string | null) => ({ onBehalfOfUserId: userId, ownerUnread: userId !== chosenBy })

export const ownerChanged = (taskId: string, fromUserId: string, toUserId: string, actor: TaskActor): TaskActivityEntry =>
  ({ taskId, kind: 'OWNER_CHANGED', actor, detail: { fromUserId, toUserId } })

/**
 * Gives the task to `toUserId`. `seen`: its owner when whoever changes it last looked. The caller has asked who may. Also
 * what releases a task held because its owner lost access, to no run pending: the same owner may be chosen again then.
 */
export async function changeOwner({ taskId, toUserId, actor, byUserId, seen }: {
  taskId: string; toUserId: string; actor: TaskActor; byUserId: string | null; seen?: string
}): Promise<void> {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { projectId: true, onBehalfOfUserId: true, runState: true, runStateReason: true, runStartedBy: true, runOnBehalfOfUserId: true },
  })
  if (!task) throw new HttpError(404, 'Task not found')
  if (!(await personMayWorkInProject(task.projectId, toUserId))) throw new HttpError(400, 'That person can’t work in this project. Nothing was changed.')
  const from = task.onBehalfOfUserId
  const releases = task.runState === 'RUN_BLOCKED' && task.runStateReason === LOST_ACCESS_REASON
  // The same change sent again is done.
  if (from === toUserId && !releases) return
  if (seen !== undefined && seen !== from) throw new HttpError(409, OWNER_CHANGED_MEANWHILE)

  const { count } = await prisma.task.updateMany({
    where: { id: taskId, onBehalfOfUserId: from, runState: task.runState, runStateReason: task.runStateReason },
    data: {
      ...(from === toUserId ? {} : ownedBy(toUserId, byUserId)),
      ...(releases ? withExecutionState({ runState: 'RUN_NONE', runStateReason: null }) : {}),
      ...(from === toUserId ? {} : runPersonAfter(task)),
    },
  })
  if (count === 0) throw new HttpError(409, OWNER_CHANGED_MEANWHILE)
  if (from !== toUserId) {
    await recordTaskActivity(ownerChanged(taskId, from, toUserId, actor))
    // What waited for the last owner to read it goes on for one who took it themselves.
    if (toUserId === byUserId) await goOnOnceRead(taskId)
  }
  await notifyProjectBoards(task.projectId)
  triggerSnapshotPush()
}

/** A run under way stays with whose access it has: its owner's then, until it ends. Any later one nobody made is the new owner's. */
function runPersonAfter(task: { runState: string; runStartedBy: string | null; runOnBehalfOfUserId: string | null; onBehalfOfUserId: string }): Prisma.TaskUpdateManyMutationInput {
  // A person's run without its person is that of someone who has left (`starterLeft`): it stays nobody's.
  if (task.runState === 'RUN_ACTIVE') return task.runOnBehalfOfUserId || startedForAPerson(task.runStartedBy) ? {} : { runOnBehalfOfUserId: task.onBehalfOfUserId }
  return startedForAPerson(task.runStartedBy) ? {} : { runOnBehalfOfUserId: null }
}

/** Its owner has read it, in person: a start that waited for that goes on. Whether there was something to read; nothing for anyone else. */
export async function ownerHasRead(taskId: string, userId: string): Promise<boolean> {
  const { count } = await prisma.task.updateMany({ where: { id: taskId, onBehalfOfUserId: userId, ownerUnread: true }, data: { ownerUnread: false } })
  if (count === 0) return false
  await goOnOnceRead(taskId)
  return true
}

/**
 * Whoever started these runs works there no more, so they are nobody's: one still waiting to start would use its owner's
 * access, who didn't ask for it, and waits for them to read it.
 */
export async function starterLeft(where: Prisma.TaskWhereInput & { runOnBehalfOfUserId: string }): Promise<void> {
  await prisma.$transaction([
    prisma.task.updateMany({ where: { AND: [where, WAITING_START] }, data: { ownerUnread: true } }),
    prisma.task.updateMany({ where, data: { runOnBehalfOfUserId: null } }),
  ])
}

/** Review, by its new owner. */
export const readAsOwner = async (args: { taskId: string }, context: { user?: { id: string } | null }): Promise<{ ok: true }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof args?.taskId !== 'string' || !args.taskId) throw new HttpError(400, 'Name the task')
  await requireTaskAccess(args.taskId, context.user.id, 'Reviewing this task')
  if (await ownerHasRead(args.taskId, context.user.id)) {
    await markTaskNotificationsHandled(args.taskId)
    return { ok: true }
  }
  const task = await prisma.task.findUnique({ where: { id: args.taskId }, select: { onBehalfOfUserId: true } })
  if (task && task.onBehalfOfUserId !== context.user.id) throw new HttpError(409, 'Someone else owns this task now, so it is theirs to review. Nothing was changed.')
  return { ok: true }
}
