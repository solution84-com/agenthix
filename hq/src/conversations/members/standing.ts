/**
 * Whether a person is still in a conversation, for work done for them (collaboration safeguards, section 6; security
 * rule 22): a turn answering someone who left or was removed does no more for them, and no work it starts for them
 * is admitted. Asked where work is admitted (`work/boundaries.ts`), where a turn's authority is minted
 * (`tools/mintTurnCapability.ts`), at every tool call of a turn (`server/controlplane/runPerson.ts`), and where a
 * turn takes its messages (`leadTurns.ts`), so none waits for the room sweep.
 *
 * Only a definite no counts: in a task's conversation (its people come from its project), and in a conversation with
 * no person's member row, everyone the other checks admit stays in (the reading rule admits nobody to such a
 * conversation, so nothing reaches here for one).
 */
import { prisma } from 'wasp/server'

export const NO_LONGER_IN_IT = "you're no longer in this conversation"

export interface StandingDeps {
  /** The people with a member row, and its home; null for a conversation that is gone. */
  facts(conversationId: string): Promise<{ home: string; people: string[] } | null>
}

const liveDeps: StandingDeps = {
  async facts(conversationId) {
    const row = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { home: true, members: { where: { personId: { not: null } }, select: { personId: true } } },
    })
    return row ? { home: row.home, people: row.members.map(m => m.personId!) } : null
  },
}

/** Whether this person is the only one in the conversation: nobody else reads what is answered there. Never a task's. */
export async function aloneInConversation(conversationId: string, personId: string, deps: StandingDeps = liveDeps): Promise<boolean> {
  const facts = await deps.facts(conversationId)
  return !!facts && facts.home !== 'TASK' && facts.people.length === 1 && facts.people[0] === personId
}

/** Whether work may still be done for this person in this conversation. */
export async function stillInConversation(conversationId: string, personId: string, deps: StandingDeps = liveDeps): Promise<boolean> {
  const facts = await deps.facts(conversationId)
  if (!facts) return false
  if (facts.home === 'TASK' || facts.people.length === 0) return true
  return facts.people.includes(personId)
}
