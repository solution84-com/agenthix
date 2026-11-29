/**
 * The lines hq writes in the main conversation when its people change (the unit's collaboration members spec): someone
 * added, removed or leaving, made an admin or a member again, and a space home passing on. Each is written in the same
 * transaction as the change it records, so a change that did nothing writes nothing and each change is written once.
 *
 * - **Ids, never a person's name** (adr-0100: a name must not outlive its person's erasure): the screens name them
 *   from the conversation's `named` people, and an erased person reads "Former member". An agent is named, as hq's
 *   other lines name agents.
 * - **Shown to everyone in the conversation**: hq's own words, labelled with no place (`onlyFrom` with nothing from),
 *   so a member who cannot access the home reads them too. They carry nothing of what was said.
 */
import type { Prisma } from '@prisma/client'
import type { MembershipLine, MembershipLineBody } from '@agenthix/core'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { appendMessageIn } from '../store/messages'
import { conversationEvents } from '../coordinator/events'

type Tx = Prisma.TransactionClient

/** The line's own words, for a client that does not know `membership`: no person is named. */
export function membershipLineText(line: MembershipLine, agentName: string | null = null): string {
  const who = line.agentId ? agentName ?? 'An agent' : 'Someone'
  switch (line.change) {
    case 'added': return `${who} was added to the conversation.`
    case 'removed': return `${who} was removed from the conversation.`
    case 'left': return 'Someone left the conversation.'
    case 'left_organisation': return 'Someone left the organisation, and so the conversation.'
    case 'made_admin': return 'Someone was made an admin of the conversation.'
    case 'made_member': return 'Someone is a member of the conversation again, no longer an admin.'
    case 'home_passed': return "The conversation's home is now another member's own space."
  }
}

/** Lines written in a transaction, sent to the conversation's screens once it has committed. */
export class WrittenLines {
  private readonly lines: Array<{ conversationId: string; message: ConversationMessageView }> = []

  add(conversationId: string, message: ConversationMessageView): void {
    this.lines.push({ conversationId, message })
  }

  send(): void {
    for (const { conversationId, message } of this.lines) conversationEvents.message(conversationId, message)
  }
}

export type LineFacts = Omit<MembershipLine, 'at'>

/** Writes one membership line in the main conversation, inside the change's own transaction. */
export async function writeMembershipLine(tx: Tx, conversationId: string, facts: LineFacts, written: WrittenLines | null): Promise<void> {
  const agentName = facts.agentId ? (await tx.agent.findUnique({ where: { id: facts.agentId }, select: { name: true } }))?.name ?? null : null
  const line: MembershipLine = { ...facts, at: new Date().toISOString() }
  const body: MembershipLineBody = { text: membershipLineText(line, agentName), membership: line }
  const { message } = await appendMessageIn(tx, {
    conversationId, role: 'PLATFORM', kind: 'NOTICE', body,
    alsoFrom: [], onlyFrom: true,
  })
  written?.add(conversationId, message)
}
