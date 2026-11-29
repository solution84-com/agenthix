/**
 * Steer (collaboration, someone else's run): a person's message into a task's run that is going. It joins that run,
 * which stays on behalf of its starter and is checked against them (ADR-0101): the run's capability, tools and
 * approvals are its starter's whoever writes to it, and the message changes none of them. The message joins the
 * task's conversation under its sender, written taken so no turn of the task's lead answers it too (the run does),
 * and the line "Sam steered" is written by id once the site says the run has it.
 *
 * - **Who.** Whoever may stop the task's run may steer it: a Member or Admin of its project (ADR-0095), checked by the
 *   caller (`requireTaskAccess`) as `stopTask` checks it.
 * - **Never a conversation's worker.** Only a task's run is looked for here, and the site refuses any other run
 *   (`notTask`).
 * - **Which harness.** The Claude harness only: an OpenCode run is refused with words saying why, from the task's
 *   session's runtime, and again by the site from the run's own.
 */
import { createHash } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import { OPENCODE_RUNTIME, type RunSteerRefusal } from '@agenthix/core'
import { Prisma } from '@prisma/client'
import * as dispatchService from '../agents/dispatchService'
import * as siteRuntimeStore from '../sessions/siteRuntimeStore'
import { rethrowSiteUnreachableAsHttp } from '../storage/httpErrors'
import { ChannelRequestFailed } from '../sites/channel'
import { METHOD_TOO_NEW_CODE } from '../sites/channel/methodSince'
import { appendMessage } from '../conversations/store/messages'
import { conversationEvents } from '../conversations/coordinator/events'
import { recordRunAct } from '../conversations/work/runActs'
import { recordSteer } from './taskSteerLine'
import type { ConversationMessageView } from '../shared/conversations/protocol'
import { Logger } from '../server/utils/logger'

const logger = new Logger('TaskSteer')

export const STEER_HARNESS = "This agent can't take a message while it works. Stop the run, then send your message."
export const STEER_NO_RUN = "No run of this task is going now, so your message wasn't sent. Write it in the task's conversation to start one."
export const STEER_STARTING = "The run is still starting, so your message wasn't sent. Send it again in a moment."
export const STEER_NOT_TASK = "This run can't take a message from you. Nothing was sent."

const REFUSALS: Record<RunSteerRefusal, string> = {
  ended: STEER_NO_RUN, starting: STEER_STARTING, harness: STEER_HARNESS, notTask: STEER_NOT_TASK,
}

export type SteerOutcome =
  | { delivered: true; message: ConversationMessageView | null; duplicate: boolean }
  | { delivered: false; status: 409; refusal: string }

/** Whether the task's run takes a steer on its harness: its session's, the Claude harness when none is recorded. */
export async function harnessTakesSteer(taskId: string): Promise<boolean> {
  const session = await prisma.agentSession.findUnique({ where: { taskId }, select: { runtime: true } })
  return (session?.runtime ?? null) !== OPENCODE_RUNTIME
}

/** The steer's id at the site, the same for the same message sent again: a UUID made from the message's own id. */
export function steerIdOf(runId: string, userId: string, clientMessageId: string): string {
  const h = createHash('sha256').update(`${runId}\0${userId}\0${clientMessageId}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

/**
 * Delivers a steer and records it. The caller has checked who may steer. Refused (no run going, a harness that takes
 * none, a site older than 1.4), nothing is written; a site that does not answer is a 503 with its words.
 * `thread`: the task's conversation to write into, when the message comes from it (the message box); otherwise the
 * task's own, opened for it when it has none.
 */
export async function deliverSteer(input: {
  taskId: string; userId: string; text: string; clientMessageId: string; thread?: { id: string }
}): Promise<SteerOutcome> {
  const { taskId, userId, text, clientMessageId } = input
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true, runState: true, runId: true, assignedAgentId: true } })
  if (!task) throw new HttpError(404, 'Task not found')

  // Sent again after it was delivered: the message already written is the answer, whatever the run does now.
  const known = input.thread ?? await threadOf(taskId)
  if (known) {
    const stored = await prisma.conversationMessage.findUnique({
      where: { conversationId_clientMessageId: { conversationId: known.id, clientMessageId } }, select: { id: true },
    })
    if (stored) return { delivered: true, message: null, duplicate: true }
  }

  if (task.runState !== 'RUN_ACTIVE' || !task.runId) return { delivered: false, status: 409, refusal: STEER_NO_RUN }
  if (!(await harnessTakesSteer(taskId))) return { delivered: false, status: 409, refusal: STEER_HARNESS }

  let answer
  let runId: string
  try {
    const siteId = await dispatchService.resolveSiteIdForTask(taskId)
    const active = await siteRuntimeStore.listRuns(siteId, { taskId, activeOnly: true })
    const run = active.find(r => r.id === task.runId) ?? active[0]
    if (!run) return { delivered: false, status: 409, refusal: STEER_NO_RUN }
    runId = run.id
    answer = await siteRuntimeStore.steerRun(siteId, { runId, steerId: steerIdOf(runId, userId, clientMessageId), text, byUserId: userId })
  } catch (err) {
    if (err instanceof ChannelRequestFailed && err.code === METHOD_TOO_NEW_CODE) return { delivered: false, status: 409, refusal: err.message }
    rethrowSiteUnreachableAsHttp(err)
  }
  if (!answer.delivered) return { delivered: false, status: 409, refusal: REFUSALS[answer.reason] ?? STEER_NOT_TASK }

  // The run has it: what follows records it, and a failure to record is logged, never thrown (the steer happened).
  try {
    const thread = known ?? await openThread(taskId, task.projectId, userId)
    const { message, duplicate } = await appendMessage({
      conversationId: thread.id, role: 'PERSON', kind: 'TEXT', body: { text }, authorId: userId, clientMessageId, queueState: 'TAKEN',
    })
    if (!duplicate) {
      conversationEvents.message(thread.id, message)
      await recordRunAct({ taskId, runId, act: 'steered', byUserId: userId, messageId: message.id })
      await recordSteer({ taskId, runId, messageId: message.id, userId, agentId: task.assignedAgentId })
    }
    return { delivered: true, message, duplicate }
  } catch (err) {
    logger.error(`a steer of run ${runId} by ${userId} was delivered but not recorded`, err)
    return { delivered: true, message: null, duplicate: false }
  }
}

async function threadOf(taskId: string): Promise<{ id: string } | null> {
  const row = await prisma.conversation.findUnique({ where: { taskId }, select: { id: true, status: true } })
  return row && row.status !== 'CLOSED' ? { id: row.id } : null
}

/** The task's conversation, opened for a steer when it has none yet: the steer and its line need somewhere to be. */
async function openThread(taskId: string, projectId: string, userId: string): Promise<{ id: string }> {
  try {
    return await prisma.conversation.create({
      data: { home: 'TASK', taskId, projectId, openedById: userId, agentId: null }, select: { id: true },
    })
  } catch (err) {
    // Opened meanwhile by someone else: that one is the task's.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const winner = await prisma.conversation.findUnique({ where: { taskId }, select: { id: true } })
      if (winner) return winner
    }
    throw err
  }
}
