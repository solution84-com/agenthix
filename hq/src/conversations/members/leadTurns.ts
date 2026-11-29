/**
 * Which waiting messages the lead may take a turn for (the unit's collaboration members spec; safeguards, section 6),
 * decided under the conversation's row lock as a turn is claimed (coordinator/claim.ts):
 *
 * - **A conversation of people only** (no agent in it) never runs the lead: no model is called, and what its people
 *   say is set aside as it arrives, so an agent added later does not answer everything said before it came.
 * - **Someone who has left or been removed** is answered no more: their messages still waiting are set aside.
 *
 * Set aside means taken with no turn (`queueState: TAKEN`, `turnId` null): shown as said, never answered. In a
 * task's conversation nothing is set aside.
 */
import type { Prisma } from '@prisma/client'

export interface LeadConversation { id: string; home: string; agentId: string | null }

/** No agent is in it: the lead never runs. A task's conversation is answered by its task's agent, so never this. */
export function isPeopleOnly(conversation: { home: string; agentId: string | null }): boolean {
  return conversation.home !== 'TASK' && conversation.agentId === null
}

/** The messages to set aside: all of them in a conversation of people only, else those whose author is not among `people` (empty: no member rows, nobody is). */
export function setAsideOf<M extends { id: string; authorId: string | null }>(conversation: LeadConversation, pending: readonly M[], people: readonly string[]): M[] {
  if (conversation.home === 'TASK') return []
  if (isPeopleOnly(conversation)) return [...pending]
  if (people.length === 0) return []
  return pending.filter(m => m.authorId !== null && !people.includes(m.authorId))
}

/** The waiting messages the lead may answer, after setting aside the rest in the same transaction. */
export async function answerableByLead<M extends { id: string; authorId: string | null }>(
  tx: Prisma.TransactionClient, conversation: LeadConversation, pending: readonly M[],
): Promise<M[]> {
  if (pending.length === 0 || conversation.home === 'TASK') return [...pending]
  const rows = await tx.conversationMember.findMany({ where: { conversationId: conversation.id, personId: { not: null } }, select: { personId: true } })
  const aside = setAsideOf(conversation, pending, rows.map(r => r.personId!))
  if (aside.length === 0) return [...pending]
  await tx.conversationMessage.updateMany({ where: { id: { in: aside.map(m => m.id) }, turnId: null }, data: { queueState: 'TAKEN' } })
  const gone = new Set(aside.map(m => m.id))
  return pending.filter(m => !gone.has(m.id))
}
