/**
 * Each person's own pick of model in a shared conversation (the unit's collaboration spec, *Which model answers*):
 * *Automatic* (none), or a model via a provider that answers that person's messages, from every agent that answers
 * them. It is kept on their member row, shown only to them, and never changes the answers to anyone else's messages.
 * Switching writes a quiet line only they see: in the main conversation while they alone are in it, otherwise in their
 * own Private channel.
 *
 * In a task's conversation, the conversation's one model stands
 * (modelChoice.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import { AUTOMATIC_MODEL, type ModelViaProvider } from '@agenthix/core'
import type { ConversationHomeRef } from '../contract'
import { peopleIn } from '../members/reading'
import { openPrivateChannel } from '../store/routing'
import { appendMessage } from '../store/messages'
import { conversationEvents } from '../coordinator/events'
import { choiceLabel, choiceValue, talkingRequest } from '../access/talkingModel'
import { conversationOffer, resolve } from '../../routing/resolver'

/** Whether a person's own pick decides here: anywhere but a task's conversation, whose one model stands. */
export async function picksArePersonal(ref: Pick<ConversationHomeRef, 'home'>): Promise<boolean> {
  return ref.home !== 'TASK'
}

/** The person's pick as the picker shows it: a model's value, or `AUTOMATIC_MODEL`. */
export async function personPickValue(conversationId: string, userId: string): Promise<string> {
  const row = await prisma.conversationMember.findFirst({ where: { conversationId, personId: userId }, select: { modelPick: true, modelPickProviderId: true } })
  return row?.modelPick && row.modelPickProviderId ? choiceValue({ providerId: row.modelPickProviderId, model: row.modelPick }) : AUTOMATIC_MODEL
}

/** Where the line only this person sees goes: the main conversation while they alone are in it, else their Private channel. */
async function ownPart(conversationId: string, userId: string): Promise<string | null> {
  if ((await peopleIn(conversationId)).length < 2) return null
  return openPrivateChannel(prisma, conversationId, userId)
}

/**
 * Sets the person's pick (`null`: *Automatic*), checked by the caller against what may run, and writes the line.
 * Picking what they already have changes nothing.
 */
export async function setPersonPick(ref: ConversationHomeRef, userId: string, choice: ModelViaProvider | null): Promise<void> {
  const member = await prisma.conversationMember.findFirst({ where: { conversationId: ref.id, personId: userId }, select: { id: true, modelPick: true, modelPickProviderId: true } })
  if (!member) throw new HttpError(404, 'Conversation not found')
  const same = choice
    ? member.modelPick === choice.model && member.modelPickProviderId === choice.providerId
    : member.modelPick === null && member.modelPickProviderId === null
  if (same) return
  await prisma.conversationMember.update({
    where: { id: member.id }, data: { modelPick: choice?.model ?? null, modelPickProviderId: choice?.providerId ?? null },
  })
  const label = choice ? await choiceLabel(choice) : 'Automatic'
  const channelId = await ownPart(ref.id, userId)
  const { message } = await appendMessage({
    conversationId: ref.id, role: 'PLATFORM', kind: 'NOTICE', authorId: userId, body: { text: `Switched to ${label}` },
    alsoFrom: [], onlyFrom: true, ...(channelId && { channelId }),
  })
  conversationEvents.message(ref.id, message)
}

/** The person's messages the latest turn that answered them took, when it failed: sent again after a switch. */
async function failedInputsOf(conversationId: string, userId: string): Promise<string[]> {
  const turn = await prisma.inferenceTurn.findFirst({
    where: { conversationId, actingUserId: userId, endedAt: { not: null } }, orderBy: { endedAt: 'desc' }, select: { id: true, state: true },
  })
  if (!turn || turn.state !== 'FAILED') return []
  const rows = await prisma.conversationMessage.findMany({ where: { turnId: turn.id, role: 'PERSON', kind: 'TEXT', authorId: userId }, select: { id: true } })
  return rows.map(r => r.id)
}

/**
 * The offer made when the model a person picked cannot be used now (its provider stopped working), taken on their
 * say: their pick moves to it, and their message the failed turn took is sent again. Worked out here, never taken
 * from the caller; only their own pick moves.
 */
export async function switchPersonToOffer(ref: ConversationHomeRef, userId: string): Promise<void> {
  const req = await talkingRequest(ref, userId)
  if ((await resolve(req)).ok) throw new HttpError(409, 'The model this conversation talks on works')
  const offer = await conversationOffer({ ...req, conversationId: ref.id })
  if (!offer) throw new HttpError(409, 'There is no other model to continue on')
  await setPersonPick(ref, userId, offer)
  const resend = await failedInputsOf(ref.id, userId)
  if (resend.length > 0) await prisma.conversationMessage.updateMany({ where: { id: { in: resend } }, data: { turnId: null, queueState: null } })
}
