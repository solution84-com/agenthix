/**
 * Admitting a person's message (conversation layer spec, A message while a reply streams): the sender is
 * checked as a speaker, the message stored with the client's id and its place in order — a repeat is the same
 * message — and, when a turn is running, stored as waiting. By the sender's setting it then waits for that turn
 * (WAIT) or stops it (INTERRUPT) when that turn acts for them (interruptOwn.ts); either way the waiting messages are
 * taken in order when the turn ends.
 *
 * A spoken message (voice, phase 5) is admitted the same way. It is recorded as spoken only from the person who
 * holds voice in the conversation, and keeps their voice from ending for silence.
 */
import { HttpError, prisma } from 'wasp/server'
import { SHARED_FILES_PER_MESSAGE, attachmentRefsOf, sharedFilesOf } from '@agenthix/core'
import { MESSAGE_MAX_CHARS, type SendConversationMessageArgs, type SendConversationMessageResult } from '../../shared/conversations/protocol'
import { requireConversationSpeaker } from '../readingRule'
import { appendMessageIn } from '../store/messages'
import { conversationEvents } from './events'
import { scheduleConversation } from './scheduler'
import { interruptOwnTurn } from './interruptOwn'
import { voiceSession } from '../voice/registry'
import { requirePickedSkill } from '../work/pickedSkill'
import { announceCommentSend, bodyOf, openTargetIn, prepareCommentSend, recordCommentSendIn } from '../../comments/sending'
import { ATTACHMENTS_NOT_ADDED, idsForShared, linkAttachmentsIn, sharedShapeOf, unsentAttachmentsIn } from '../attachments/records'
import { sendPartOf } from '../parts'
import type { PlaceValue } from '../sourcePlaces'
import { partOfTurn } from '../store/routing'
import { inTimeline } from '../store/timeline'
import { joinMentionedAgents } from '../answering/mentions'
import { steerFromMessage } from '../taskThread/steerMessage'

/** The longest client message id taken: a UUID, with room to spare (as startConversation.ts). */
const CLIENT_ID_MAX = 100

const TOO_MANY = `A message carries at most ${SHARED_FILES_PER_MESSAGE} photos or files, each added from the message box`

/**
 * The attachments a message carries, by id (adr-0203): each uploaded first, its record checked when the message is
 * admitted. A client before 1.4 names them by file name in `shared` (deprecated), each kept as an attachment by
 * `shareConversationFile`; those names are taken as the sender's unsent attachments of those names.
 */
async function requireAttachmentIds(args: SendConversationMessageArgs, conversationId: string, userId: string): Promise<string[]> {
  const given = args?.attachments
  if (given !== undefined && given !== null) {
    const refs = attachmentRefsOf(given, SHARED_FILES_PER_MESSAGE + 1)
    if (!Array.isArray(given) || given.length > SHARED_FILES_PER_MESSAGE || refs.length !== given.length) throw new HttpError(400, TOO_MANY)
    return refs.map(r => r.id)
  }
  const legacy = args?.shared
  if (legacy === undefined || legacy === null) return []
  const shared = sharedFilesOf(legacy)
  if (!Array.isArray(legacy) || legacy.length > SHARED_FILES_PER_MESSAGE || shared.length !== legacy.length) throw new HttpError(400, TOO_MANY)
  const ids = await idsForShared(conversationId, userId, legacy as Array<{ name: string; id?: unknown }>)
  if (ids) return ids
  // Sent again: the stored message already carries them.
  const stored = typeof args.clientMessageId === 'string' && await prisma.conversationMessage.findUnique({
    where: { conversationId_clientMessageId: { conversationId, clientMessageId: args.clientMessageId } }, select: { id: true },
  })
  if (stored) return []
  throw new HttpError(400, ATTACHMENTS_NOT_ADDED)
}

function requireMessage(args: SendConversationMessageArgs, withShared: boolean): { text: string; clientMessageId: string } {
  const text = typeof args?.text === 'string' ? args.text.trim() : ''
  if (text === '' && !withShared) throw new HttpError(400, 'Write a message to send')
  if (text.length > MESSAGE_MAX_CHARS) throw new HttpError(400, `A message can be at most ${MESSAGE_MAX_CHARS} characters`)
  const clientMessageId = args.clientMessageId
  if (typeof clientMessageId !== 'string' || clientMessageId === '' || clientMessageId.length > CLIENT_ID_MAX) {
    throw new HttpError(400, 'A message needs the id its client gave it')
  }
  return { text, clientMessageId }
}

/**
 * `about`: the place a message hq writes as the person is about, never a client's to say. The message carries it and
 * goes where the one rule puts it (store/routing.ts).
 */
export async function admitMessage(args: SendConversationMessageArgs, userId: string, about?: PlaceValue): Promise<SendConversationMessageResult> {
  const ref = await requireConversationSpeaker(args?.conversationId, userId)
  // The part it goes to (the *To:* choice), checked before anything else is: what it carries must be of that part.
  const part = await sendPartOf(ref, args?.to, userId)
  const ids = await requireAttachmentIds(args, ref.id, userId)
  // Each comment a message carries is checked before anything is stored (adr-0205). An empty list carries nothing.
  const carriesComments = (args?.comments !== undefined && args?.comments !== null && !(Array.isArray(args.comments) && args.comments.length === 0))
    || (args?.replyTo !== undefined && args?.replyTo !== null)
  // A message carrying comments goes where they may all go, a reply where its comment was sent, fitted again (fitting.ts).
  const comments = carriesComments ? await prepareCommentSend(args, ref.id, part, args?.to !== undefined && args?.to !== null, userId) : null
  const { text, clientMessageId } = requireMessage(args, ids.length > 0 || (Array.isArray(args?.shared) && args.shared.length > 0) || (comments?.threads.length ?? 0) > 0)
  const skill = requirePickedSkill(args?.skill)
  // In a task's conversation while its run is going, a plain message joins the run (taskThread/steerMessage.ts).
  const steered = ids.length === 0 && !comments && !skill ? await steerFromMessage(ref, args, { text, clientMessageId }, userId) : null
  if (steered) return steered

  const { message, duplicate, at } = await prisma.$transaction(async (tx) => {
    // Under the row lock the claim also takes: a turn either holds the conversation now or it does not.
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${ref.id} FOR UPDATE`
    const row = await tx.conversation.findUniqueOrThrow({ where: { id: ref.id }, select: { activeTurnId: true, activeTurnLeaseUntil: true, voiceHolderId: true } })
    const busy = row.activeTurnId !== null && row.activeTurnLeaseUntil !== null && row.activeTurnLeaseUntil >= new Date()
    // A message sent again is the one stored: its attachments are already its own.
    const stored = await tx.conversationMessage.findUnique({
      where: { conversationId_clientMessageId: { conversationId: ref.id, clientMessageId } }, select: { id: true },
    })
    // The comments' part, its channel opened now when it is the first record that must go there.
    const at = comments ? await openTargetIn(tx, ref.id, comments.target) : part
    const link = { conversationId: ref.id, userId, sourcePlace: at.place, ids }
    const rows = stored ? [] : await unsentAttachmentsIn(tx, link)
    // Beside the ids, the earlier shape, so a client before 1.4 still shows the message (it cannot open the files).
    const files = rows.length > 0 ? { attachments: rows.map(r => ({ id: r.id })), shared: rows.map(sharedShapeOf) } : {}
    const appended = await appendMessageIn(tx, {
      conversationId: ref.id,
      role: 'PERSON',
      kind: 'TEXT',
      body: { text, ...(skill && { skill }), ...files, ...(comments && bodyOf(comments)) },
      ...(comments && comments.places.length > 0 && { alsoFrom: comments.places }),
      ...(about && { alsoFrom: [about] }),
      authorId: userId,
      clientMessageId,
      queueState: busy ? 'WAITING' : null,
      // Voice speaks and hears the main conversation only.
      spoken: args.spoken === true && row.voiceHolderId === userId && at.channelId === null,
      ...(at.channelId !== null && { channelId: at.channelId }),
    })
    if (comments && !appended.duplicate && (appended.message.channelId ?? null) !== at.channelId) throw new HttpError(409, 'The message could not go where its comments may go. Nothing was sent.')
    if (!appended.duplicate) await linkAttachmentsIn(tx, { ...link, messageId: appended.message.id })
    if (!appended.duplicate && comments) await recordCommentSendIn(tx, comments, { conversationId: ref.id, channelId: at.channelId, messageId: appended.message.id, userId })
    return { ...appended, at: about ? { ...at, channelId: appended.message.channelId ?? null } : at }
  })
  const queued = message.queueState === 'WAITING'

  if (!duplicate) {
    if (message.spoken) {
      const session = voiceSession(ref.id)
      session?.activity()
      if (session) { session.trailedOff = args.trailedOff === true; session.wentOnAfter = null; session.wentOnAfterHold = false }
    }
    conversationEvents.message(ref.id, message)
    if (comments) announceCommentSend(comments, ref.id)
    // A message to one part never stops a reply being written in another.
    if (queued && (await sameTurnPart(ref.id, at.channelId))) {
      const settings = await prisma.userSettings.findUnique({ where: { userId }, select: { busyConversationMode: true } })
      // Only a reply for them: someone else's is left to finish (interruptOwn.ts).
      if (settings?.busyConversationMode === 'INTERRUPT') await interruptOwnTurn(ref.id, userId)
    }
  }
  // A mention of an agent not in it adds it, before its turn is claimed (answering/mentions.ts).
  if (!duplicate) await joinMentionedAgents(ref, text, userId, at.channelId)
  scheduleConversation(ref.id)
  // The number a client is given is the message's time (store/timeline.ts).
  const seq = inTimeline(message).seq
  return { messageId: message.id, seq, queued, duplicate }
}

/** Whether the reply being written now answers in this part (null: the main conversation), as before when there are no parts. */
async function sameTurnPart(conversationId: string, channelId: string | null): Promise<boolean> {
  const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { activeTurnId: true } })
  if (!row?.activeTurnId) return channelId === null
  return (await partOfTurn(prisma, conversationId, row.activeTurnId)) === channelId
}
