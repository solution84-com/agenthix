/**
 * *Agents answer only when mentioned* (the unit's collaboration spec, section 7, and the header's ⋯): a conversation's
 * setting, off by default, changed by its admins. While on, the lead never picks an agent: only a mention, or a
 * message only one person reads, is answered (plan.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import type { SetAgentsAnswerOnlyWhenMentionedArgs } from '@agenthix/core'
import { requireConversationSpeaker } from '../readingRule'
import { requireConversationAdmin } from '../members/reading'

export const setAgentsAnswerOnlyWhenMentioned = async (
  args: SetAgentsAnswerOnlyWhenMentionedArgs, context: { user?: { id: string } | null },
): Promise<void> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof args?.on !== 'boolean') throw new HttpError(400, 'Say whether agents answer only when mentioned. Nothing was changed.')
  const ref = await requireConversationSpeaker(args.conversationId, context.user.id)
  if (ref.home === 'TASK') throw new HttpError(409, "A task's conversation has no such setting. Nothing was changed.")
  await requireConversationAdmin(ref, context.user.id)
  await prisma.conversation.update({ where: { id: ref.id }, data: { agentsAnswerOnlyWhenMentioned: args.on } })
}
