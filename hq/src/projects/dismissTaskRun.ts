import { type DismissTaskRun } from 'wasp/server/operations'
import { HttpError } from 'wasp/server'
import { requireTaskAccess } from './resourceEntitlement'
import { isAnswerWait } from '../agents/taskExecutionReasons'
import { stopWaiting } from '../conversations/agentConversations/stopWaiting'
import { notifyBoardsOfTasks } from './boardNotify'
import { clearEndedRun } from './clearRun'

/**
 * Clears a failed or blocked run back to no run pending (spec §6), the other way
 * a person answers one besides running it again; a tool request it left
 * unanswered is replaced. Same permission as Run. A task
 * blocked because its person lost access is not cleared here: only reassigning
 * it, which a project admin does, releases that (adr-0089). On a task waiting
 * for an answer, Dismiss is *stop waiting* (agentConversations/stopWaiting.ts):
 * its open asks of other agents are cancelled first, as this person's act, and
 * a person's question stays open and holds the task up no longer.
 */
export const STOPPED_WAITING_TOO_LATE = 'The task is no longer waiting: its answer came first, and it carries on with it. Nothing was changed.'

export const dismissTaskRun: DismissTaskRun<{ taskId: string }, void> = async ({ taskId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  await requireTaskAccess(taskId, context.user.id, "Dismissing this task's run")
  const before = await context.entities.Task.findUnique({ where: { id: taskId }, select: { runState: true, runStateReason: true } })
  if (before?.runState === 'RUN_BLOCKED' && isAnswerWait(before.runStateReason)) {
    // An answer that woke it meanwhile wins: the task carries on with it.
    if (!(await stopWaiting(taskId, context.user.id))) throw new HttpError(409, STOPPED_WAITING_TOO_LATE)
    await notifyBoardsOfTasks([taskId])
    return
  }
  if (!(await clearEndedRun(taskId))) {
    throw new HttpError(409, 'Only a failed or blocked run can be dismissed — and a task blocked because its person lost access is released by reassigning it')
  }
}
