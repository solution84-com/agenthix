/**
 * *Stop waiting*: the one way out of a task waiting for another agent's answer, taken by Dismiss (dismissTaskRun.ts)
 * after the screen has asked. Nothing is lost silently: each open ask of the task is cancelled first, as the act of
 * the person who pressed it (its answering run stopped, the fixed reason `stopped`), and every answer not yet given
 * to the task is taken off it, so neither a late answer nor one already back reaches a later run. Only then does the
 * task stop waiting, under the same condition the wake uses, so an answer that woke it first wins.
 *
 * A person's question is not this person's to settle: it stays open, holds the task up no longer, and what comes of it
 * goes to the task's next run, whenever that is (questions/askedInRun.ts).
 *
 * A late answer finds its ask no longer asked (answers.ts takes only an asked one), and is dropped.
 */
import { prisma } from 'wasp/server'
import * as siteRuntimeStore from '../../sessions/siteRuntimeStore'
import { resolveSiteIdForSession } from '../../agents/dispatchSiteResolution'
import { personName } from '../../sessions/transcriptAuthors'
import { stopHoldingUp } from '../../questions/askedInRun'
import { isAnswerWait } from '../../agents/taskExecutionReasons'
import { withExecutionState } from '../../projects/executionState'
import { appendMessage } from '../store/messages'
import { Logger } from '../../server/utils/logger'
import { agentAskChanged } from './askEvents'

const logger = new Logger('AgentConversations')
const OPEN = ['ASKED'] as const

/**
 * Stops the task waiting; false when it was no longer waiting (an answer woke it first). The task's row is locked
 * while its asks are cancelled and it is cleared, so the wake, whose write is conditional on that row, either went
 * first (and this changes nothing) or finds the task no longer waiting.
 */
export async function stopWaiting(taskId: string, userId: string): Promise<boolean> {
  const now = new Date()
  const cancelled = await prisma.$transaction(async (tx) => {
    const row = await tx.$queryRaw<{ runState: string; runStateReason: string | null }[]>`SELECT "runState", "runStateReason" FROM "Task" WHERE id = ${taskId} FOR UPDATE`
    if (row[0]?.runState !== 'RUN_BLOCKED' || !isAnswerWait(row[0].runStateReason)) return null
    const open = await tx.agentAsk.findMany({ where: { askingTaskId: taskId, state: { in: [...OPEN] } } })
    await tx.agentAsk.updateMany({
      where: { id: { in: open.map(a => a.id) }, state: { in: [...OPEN] } },
      data: { state: 'CANCELLED', failureReason: 'stopped', decidedAt: now, decidedById: userId, deliveredAt: now },
    })
    // Answers already back but not yet given to a run: taken off the task, as the person was told.
    await tx.agentAsk.updateMany({ where: { askingTaskId: taskId, deliveredAt: null }, data: { deliveredAt: now } })
    await stopHoldingUp(tx, taskId)
    await tx.task.update({ where: { id: taskId }, data: withExecutionState({ runState: 'RUN_NONE', runStateReason: null }) })
    return open
  })
  if (!cancelled) return false
  for (const ask of cancelled) {
    agentAskChanged(taskId, ask.id)
    if (ask.state === 'ASKED' && ask.answeringRunId) await stopAnsweringRun(ask.answeringSessionId, ask.answeringRunId, userId)
    const agent = (await prisma.agent.findUnique({ where: { id: ask.askedAgentId }, select: { name: true } }))?.name ?? 'the other agent'
    await appendMessage({
      conversationId: ask.conversationId, role: 'PLATFORM', kind: 'NOTICE', alsoFrom: [], onlyFrom: true,
      body: { text: `The task stopped waiting for ${agent}'s answer: if it comes, it won't reach the task.` },
    }).catch(err => logger.warn(`could not say ask ${ask.id} was stopped: ${String(err)}`))
  }
  return true
}

/** Best effort: the ask is already cancelled, so whatever the run still says is dropped. */
async function stopAnsweringRun(sessionId: string | null, runId: string, userId: string): Promise<void> {
  try {
    const session = sessionId ? await prisma.agentSession.findUnique({ where: { id: sessionId } }) : null
    if (!session) return
    const siteId = await resolveSiteIdForSession(session)
    await siteRuntimeStore.cancelRun(siteId, runId, undefined, await personName(userId))
  } catch (err) {
    logger.warn(`could not stop answering run ${runId}; its answer will be dropped: ${err instanceof Error ? err.message : String(err)}`)
  }
}
