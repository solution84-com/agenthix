/**
 * What is kept of a steer beside its line in the task's conversation (taskSteer.ts): the Activity tab's "You steered
 * Kernel", and the task page's "You steered at 10:42: …" in Now, for the one who sent it.
 *
 * A run's activity rows are one of a kind per run (`[runId, kind]`), and a run can be steered many times, so a steer's
 * row names its run in `detail`, with the message and the run's agent, by id. Never the message's words: those stay
 * sealed in the conversation, read from there for their sender alone.
 */
import { prisma } from 'wasp/server'
import { toMessageView } from '../conversations/store/messages'
import { personActor, recordTaskActivity } from './taskActivity'

export type YourSteer = { at: string; text: string }

export async function recordSteer(e: { taskId: string; runId: string; messageId: string; userId: string; agentId: string | null }): Promise<void> {
  await recordTaskActivity({
    taskId: e.taskId, kind: 'RUN_STEERED', actor: personActor(e.userId), runId: null,
    detail: { runId: e.runId, messageId: e.messageId, agentId: e.agentId },
  })
}

/** The viewer's own newest steer of this run, in their words from the task's conversation; null when they sent none. */
export async function yourLastSteer(taskId: string, runId: string, userId: string): Promise<YourSteer | null> {
  const row = await prisma.taskActivity.findFirst({
    where: { taskId, kind: 'RUN_STEERED', userId, detail: { path: ['runId'], equals: runId } },
    orderBy: { createdAt: 'desc' },
    select: { detail: true },
  })
  const messageId = (row?.detail as { messageId?: unknown } | null)?.messageId
  if (typeof messageId !== 'string') return null
  const message = await prisma.conversationMessage.findUnique({ where: { id: messageId }, include: { conversation: { select: { taskId: true } } } })
  // Only their own message, in this task's conversation.
  if (!message || message.authorId !== userId || message.conversation.taskId !== taskId) return null
  const view = toMessageView(message)
  return view.kind === 'TEXT' ? { at: message.createdAt.toISOString(), text: view.body.text } : null
}
