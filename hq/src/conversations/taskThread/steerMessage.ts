/**
 * A message written in a task's conversation while the task's run is going is a steer (collaboration, someone else's
 * run): it joins that run (projects/taskSteer.ts), written taken so the task's lead does not answer it too. Only a
 * plain message is: one carrying files, comments, a picked skill or a part, or spoken, is admitted as before. When
 * the run cannot take it (it ended, it is starting, its harness takes none, the sender may not work in the project),
 * the message is admitted as before too, and the lead answers it.
 */
import { prisma } from 'wasp/server'
import type { SendConversationMessageArgs, SendConversationMessageResult } from '../../shared/conversations/protocol'
import type { ConversationHomeRef } from '../contract'
import { mayWorkInProject } from '../../projects/membership'
import { deliverSteer } from '../../projects/taskSteer'
import { inTimeline } from '../store/timeline'

export async function steerFromMessage(
  ref: ConversationHomeRef, args: SendConversationMessageArgs, message: { text: string; clientMessageId: string }, userId: string,
): Promise<SendConversationMessageResult | null> {
  if (ref.home !== 'TASK' || !ref.taskId || !ref.projectId || message.text === '') return null
  if ((args.to !== undefined && args.to !== null) || args.spoken === true) return null
  const task = await prisma.task.findUnique({ where: { id: ref.taskId }, select: { runState: true } })
  if (task?.runState !== 'RUN_ACTIVE') return null
  if (!(await mayWorkInProject(ref.projectId, userId))) return null
  const outcome = await deliverSteer({ taskId: ref.taskId, userId, text: message.text, clientMessageId: message.clientMessageId, thread: { id: ref.id } })
  if (!outcome.delivered || !outcome.message) return null
  return { messageId: outcome.message.id, seq: inTimeline(outcome.message).seq, queued: false, duplicate: outcome.duplicate }
}
