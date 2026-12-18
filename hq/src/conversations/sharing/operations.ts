/**
 * Share's two operations (the unit's collaboration spec, section 5; security rule 6): the preview, then the share.
 * The share is the sharer's own message of the main conversation, under their name, with no source place: it is their
 * act, and they are accountable for it as for anything they type there. Its body is built here from an allow-list
 * (the words and the label), never from the source's body.
 *
 * A share is refused unless the preview it was made from still says who will see it: its key names the members who
 * cannot access where it came from, so a member who joined, or lost access, since the preview makes the sharer look
 * again. It is written by `postShareIn` (post.ts): a speaker's own message, and no request.
 */
import { HttpError, prisma } from 'wasp/server'
import type {
  GetSharePreviewArgs, ShareConversationMessageArgs, ShareConversationMessageResult, SharePreview,
} from '@agenthix/core'
import { MESSAGE_MAX_CHARS } from '../../shared/conversations/protocol'
import { requireConversationReader, requireConversationSpeaker } from '../readingRule'
import { postShareIn } from './post'
import { inTimeline } from '../store/timeline'
import { conversationEvents } from '../coordinator/events'
import { cannotAccessOf, previewKeyOf, previewOf, shareSourceFor, SHARE_NOT_FOUND } from './shareSource'

type Ctx = { user?: { id: string } | null }

export const PREVIEW_CHANGED = 'Who can see this has changed since the preview. Look at it again. Nothing was shared.'
const CLIENT_ID_MAX = 100

function requireText(given: unknown, own: string): string {
  if (given === undefined || given === null) return own
  const text = typeof given === 'string' ? given.trim() : ''
  if (text === '') throw new HttpError(400, 'Write what to share. Nothing was shared.')
  if (text.length > MESSAGE_MAX_CHARS) throw new HttpError(400, `A message can be at most ${MESSAGE_MAX_CHARS} characters. Nothing was shared.`)
  return text
}

export const getSharePreview = async (args: GetSharePreviewArgs, context: Ctx): Promise<SharePreview> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  if (ref.home === 'TASK') throw new HttpError(404, SHARE_NOT_FOUND)
  return previewOf(await shareSourceFor(ref.id, args?.messageId, userId), userId)
}

export const shareConversationMessage = async (args: ShareConversationMessageArgs, context: Ctx): Promise<ShareConversationMessageResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationSpeaker(args?.conversationId, userId)
  if (ref.home === 'TASK') throw new HttpError(404, SHARE_NOT_FOUND)
  const clientMessageId = args?.clientMessageId
  if (typeof clientMessageId !== 'string' || clientMessageId === '' || clientMessageId.length > CLIENT_ID_MAX) {
    throw new HttpError(400, 'A share needs the id its client gave it. Nothing was shared.')
  }
  const stored = await prisma.conversationMessage.findUnique({
    where: { conversationId_clientMessageId: { conversationId: ref.id, clientMessageId } }, select: { id: true, createdAt: true, authorId: true },
  })
  if (stored && stored.authorId !== userId) throw new HttpError(409, 'That id is taken by another message. Nothing was shared.')
  if (stored) return { messageId: stored.id, seq: stored.createdAt.getTime(), duplicate: true }
  const source = await shareSourceFor(ref.id, args?.messageId, userId)
  const preview = await previewOf(source, userId)
  if (typeof args?.previewKey !== 'string' || args.previewKey !== preview.previewKey) throw new HttpError(409, PREVIEW_CHANGED)
  const text = requireText(args?.text, source.text)

  const { message, duplicate } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${ref.id} FOR UPDATE`
    // Under the lock: the source is still there, and the sharer still in the conversation.
    const still = await tx.conversationMessage.findFirst({ where: { id: source.record.id, conversationId: ref.id, withdrawn: false }, select: { id: true } })
    const member = await tx.conversationMember.findFirst({ where: { conversationId: ref.id, personId: userId }, select: { id: true } })
    if (!still || !member) throw new HttpError(404, SHARE_NOT_FOUND)
    // And the preview still names everyone who cannot access it: adding a person takes this lock too.
    if (previewKeyOf(source.record.id, source.from, await cannotAccessOf(ref.id, source.places, userId)) !== args.previewKey) {
      throw new HttpError(409, PREVIEW_CHANGED)
    }
    return postShareIn(tx, { conversationId: ref.id, userId, clientMessageId, text, from: source.from })
  })
  if (!duplicate) conversationEvents.message(ref.id, message)
  return { messageId: message.id, seq: inTimeline(message).seq, duplicate }
}
