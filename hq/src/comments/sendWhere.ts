/**
 * Where a message carrying comments, or a reply from a comment's thread, would go now (the unit's comments spec,
 * section 6: the chip's "goes with a message in the Payments channel", and the reply box's "goes to"). The same
 * decision admission makes (fitting.ts), made again when the message is sent, so this read is only what the screen
 * says beforehand. It opens nothing, and names a place only to someone who can access it (the sender, who sees the
 * comment and is among that channel's readers).
 */
import { HttpError, prisma } from 'wasp/server'
import type { CommentSendWhere } from '@agenthix/core'
import { requireConversationSpeaker } from '../conversations/readingRule'
import { parsePlace } from '../conversations/sourcePlaces'
import { fitCarried, liveSendDeps, REFUSED } from './sending'
import { MAIN_TARGET } from './readers'
import { requireUser } from './reading'

type Ctx = { user?: { id: string } | null }

export type GetCommentSendWhereArgs = { conversationId: string; comments?: string[]; replyTo?: string }

export const getCommentSendWhere = async (args: GetCommentSendWhereArgs, context: Ctx): Promise<CommentSendWhere> => {
  const userId = requireUser(context)
  const ref = await requireConversationSpeaker(args?.conversationId, userId)
  let fitted
  try {
    fitted = await fitCarried({ comments: args?.comments, replyTo: args?.replyTo }, ref.id, MAIN_TARGET, false, userId, liveSendDeps())
  } catch (err) {
    if (err instanceof HttpError && err.statusCode !== 401) return { kind: 'refused', why: err.message.replace(` ${REFUSED}`, '') }
    throw err
  }
  if (!fitted) return { kind: 'main' }
  let { channelId, place } = fitted.target
  if (channelId !== null && place === null) {
    place = (await prisma.conversationChannel.findFirst({ where: { id: channelId, conversationId: ref.id }, select: { place: true } }))?.place ?? null
  }
  const parsed = place ? parsePlace(place) : null
  if (!place || !parsed || parsed.kind === 'tasks') return channelId === null ? { kind: 'main' } : { kind: 'refused', why: 'That part of the conversation was not found.' }
  if (parsed.kind === 'person') return { kind: 'private', open: channelId !== null }
  const project = await prisma.project.findUnique({ where: { id: parsed.id }, select: { name: true } })
  return { kind: 'place', place, name: project?.name ?? 'its project', open: channelId !== null }
}
