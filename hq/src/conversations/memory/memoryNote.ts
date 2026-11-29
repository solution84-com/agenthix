/**
 * The person's answer to a memory note in their Private channel (the unit's collaboration spec, section 9;
 * privateNote.ts writes the note):
 *
 * - **Use it here** shares it: what the note offered is posted in the main conversation as the person's own share
 *   ("Shared from memory: …", `sharedFrom: { kind: 'memory' }`), with no source place, written as every share is
 *   (sharing/post.ts): no turn answers it, and the agent uses it from the next answer. There is no "use it without
 *   showing it".
 * - **Not now** marks the note declined; nothing else is written.
 *
 * Only the note's person answers it, only in their own Private channel: any other message, someone else's note, and a
 * note of another conversation are answered alike, as not found. An answered note is not answered again: a second
 * press, or the other answer after the first, changes nothing and gives the note as it stands. The share's client id
 * is the note's, so two presses at once post it once.
 */
import { HttpError, prisma } from 'wasp/server'
import type { AnswerMemoryNoteArgs, AnswerMemoryNoteResult, MemoryNoteState } from '@agenthix/core'
import { requireConversationReader, requireConversationSpeaker } from '../readingRule'
import { postShareIn } from '../sharing/post'
import { conversationEvents } from '../coordinator/events'
import { toMessageView } from '../store/messages'
import { openJson, sealJson } from '../sealing'
import { personPlace } from '../sourcePlaces'
import { storedNoteOf, type StoredNote } from './privateNote'

type Ctx = { user?: { id: string } | null }

export const NOTE_NOT_FOUND = 'That note was not found. Nothing was shared.'

const resultOf = (note: StoredNote): AnswerMemoryNoteResult => ({ state: note.state, sharedMessageId: note.sharedMessageId ?? null })

/** The note, when it is this person's own, in their own Private channel of this conversation. */
async function ownNote(conversationId: string, messageId: unknown, userId: string): Promise<{ id: string; body: Record<string, unknown>; note: StoredNote }> {
  if (typeof messageId !== 'string' || messageId === '') throw new HttpError(404, NOTE_NOT_FOUND)
  const row = await prisma.conversationMessage.findFirst({
    where: { id: messageId, conversationId, role: 'PLATFORM', kind: 'NOTICE', channel: { place: personPlace(userId) } },
    select: { id: true, body: true },
  })
  const body = row ? openJson<Record<string, unknown>>(row.body) : null
  const note = body ? storedNoteOf(body) : null
  if (!row || !body || !note) throw new HttpError(404, NOTE_NOT_FOUND)
  return { id: row.id, body, note }
}

async function markNote(conversationId: string, id: string, body: Record<string, unknown>, note: StoredNote, state: MemoryNoteState, sharedMessageId?: string): Promise<StoredNote> {
  const next: StoredNote = { ...note, state, ...(sharedMessageId && { sharedMessageId }) }
  const row = await prisma.conversationMessage.update({ where: { id }, data: { body: sealJson({ ...body, memoryNote: next }) } })
  conversationEvents.messageUpdated(conversationId, toMessageView(row))
  return next
}

export const answerMemoryNote = async (args: AnswerMemoryNoteArgs, context: Ctx): Promise<AnswerMemoryNoteResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const answer = args?.answer
  if (answer !== 'use' && answer !== 'not_now') throw new HttpError(400, 'Answer the note with use or not_now. Nothing was changed.')
  const ref = await requireConversationReader(args?.conversationId, userId)
  const { id, body, note } = await ownNote(ref.id, args?.messageId, userId)
  if (note.state !== 'offered') return resultOf(note)
  if (answer === 'not_now') return resultOf(await markNote(ref.id, id, body, note, 'declined'))
  // A share, as a channel's message is shared (sharing/post.ts): the person's own message of the main conversation,
  // labelled as from memory, and no request: the agent uses it from the next answer. Only a speaker shares.
  await requireConversationSpeaker(ref.id, userId)
  const { message, duplicate } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${ref.id} FOR UPDATE`
    return postShareIn(tx, { conversationId: ref.id, userId, clientMessageId: `memory-note:${id}`, text: note.text, from: { kind: 'memory' } })
  })
  if (!duplicate) conversationEvents.message(ref.id, message)
  return resultOf(await markNote(ref.id, id, body, note, 'used', message.id))
}
