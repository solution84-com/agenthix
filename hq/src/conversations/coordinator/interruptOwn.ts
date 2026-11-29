/**
 * A person's Interrupt stops only their own reply (the unit's collaboration safeguards, section 8). When their setting
 * for a busy conversation is Interrupt, or they press Send now, the running turn is stopped only when it acts for them;
 * a reply being written for someone else is left to finish, and their message waits its turn. A turn that acts for no
 * one (a report on results, a continuation) is the sender's only when nobody else is in the conversation.
 *
 * The turn checked is the turn stopped: the live turn here is stopped only when it is that one, and the row only while
 * it still runs.
 */
import { prisma } from 'wasp/server'
import { peopleIn } from '../members/reading'
import { liveTurn, stopLive } from './liveTurns'
import { requestStop } from './turnRecord'

export interface InterruptOwnDeps {
  activeTurn(conversationId: string): Promise<{ id: string; actingUserId: string | null } | null>
  people(conversationId: string): Promise<readonly string[]>
  stop(conversationId: string, turnId: string): Promise<void>
}

export const liveInterruptOwnDeps: InterruptOwnDeps = {
  async activeTurn(conversationId) {
    const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { activeTurnId: true } })
    if (!row?.activeTurnId) return null
    return prisma.inferenceTurn.findFirst({ where: { id: row.activeTurnId, conversationId }, select: { id: true, actingUserId: true } })
  },
  people: peopleIn,
  async stop(conversationId, turnId) {
    if (liveTurn(conversationId)?.turnId === turnId) stopLive(conversationId, 'interrupt')
    await requestStop(turnId)
  },
}

/** Whether a turn acting for `actingUserId` is this person's to interrupt. */
export function actsFor(actingUserId: string | null, userId: string, people: readonly string[]): boolean {
  if (actingUserId !== null) return actingUserId === userId
  return people.every(p => p === userId)
}

/** Stops the running turn for this person when it is theirs; true when one was stopped. */
export async function interruptOwnTurn(conversationId: string, userId: string, deps: InterruptOwnDeps = liveInterruptOwnDeps): Promise<boolean> {
  const turn = await deps.activeTurn(conversationId)
  if (!turn) return false
  if (!actsFor(turn.actingUserId, userId, turn.actingUserId === null ? await deps.people(conversationId) : [])) return false
  await deps.stop(conversationId, turn.id)
  return true
}
