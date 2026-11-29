/**
 * Several agents answering the same messages, one turn each, in order (the unit's collaboration spec, section 7:
 * "handing the floor to each in turn"). The first agent's turn takes the messages as any turn does; each later agent
 * waits as a `ConversationFloor` row and is claimed, before any newer message, as a turn of its own on the same
 * messages, acting for the same person in the same part.
 */
import type { Prisma } from '@prisma/client'
import { claimLock } from '../coordinator/lock'
import type { ClaimedTurn, TurnConversation } from '../coordinator/claim'

type Tx = Prisma.TransactionClient

export type FloorHand = { conversationId: string; actingUserId: string; channelId: string | null; inputIds: readonly string[]; queuedAt: Date }

/** Writes the agents still to answer, in order, after the turn that answers first. */
export async function handFloorIn(tx: Pick<Tx, 'conversationFloor'>, hand: FloorHand, agentIds: readonly string[]): Promise<void> {
  // One after another, so their creation order is the order they answer in.
  for (const [i, agentId] of agentIds.entries()) {
    await tx.conversationFloor.create({
      data: {
        conversationId: hand.conversationId, agentId, actingUserId: hand.actingUserId, channelId: hand.channelId,
        inputIds: [...hand.inputIds], queuedAt: hand.queuedAt, createdAt: new Date(Date.now() + i),
      },
    })
  }
}

/**
 * Under the conversation's row lock, with no live turn: the oldest agent waiting for the floor becomes this turn,
 * holding the one-turn lock. Null when none waits.
 */
export async function claimFloorIn(tx: Tx, conversation: TurnConversation, now: Date): Promise<ClaimedTurn | null> {
  const next = await tx.conversationFloor.findFirst({ where: { conversationId: conversation.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  if (!next) return null
  await tx.conversationFloor.delete({ where: { id: next.id } })
  const turn = await tx.inferenceTurn.create({
    data: {
      conversationId: conversation.id, state: 'RUNNING', trigger: 'MESSAGE', actingUserId: next.actingUserId, agentId: next.agentId,
      model: conversation.talkingModel, providerId: conversation.talkingProviderId, createdAt: next.queuedAt, startedAt: now,
    },
    select: { id: true },
  })
  if (!(await claimLock(tx, conversation.id, turn.id, now))) throw new Error(`The lock of conversation ${conversation.id} was taken while held`)
  return {
    turnId: turn.id,
    trigger: 'MESSAGE',
    conversation: { ...conversation, agentId: next.agentId },
    actingUserId: next.actingUserId,
    ...(next.channelId && { channelId: next.channelId }),
    inputIds: [...next.inputIds],
    queuedAt: next.queuedAt,
    startedAt: now,
    floorAgentId: next.agentId,
  }
}
