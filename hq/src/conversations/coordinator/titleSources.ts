/**
 * What a conversation's title is named from (the unit's collaboration spec, section 6: the title is generated from
 * main-conversation content only). A title carries no label and is shown to every member, in lists and beside runs,
 * so it is built only from records that have **no source place**: a person's own words
 * in the main conversation, and the reply only when it drew on no place. Such a record is readable by every member,
 * now and after anyone joins or loses a place, so the title never has to be redone. A reply that carries a place is
 * left out, and the name is the ask's alone.
 *
 * In a task's conversation, it is the first person message and the reply.
 */
import { prisma } from 'wasp/server'
import { openJson } from '../sealing'

export interface TitleSourceDeps {
  firstAsk(conversationId: string, unlabelledOnly: boolean): Promise<string | null>
  /** The label of the reply the turn wrote; null when it wrote none. */
  replyLabel(conversationId: string, turnId: string): Promise<{ sourcePlaces: readonly string[]; channelId: string | null } | null>
}

const live: TitleSourceDeps = {
  async firstAsk(conversationId, unlabelledOnly) {
    const first = await prisma.conversationMessage.findFirst({
      where: { conversationId, role: 'PERSON', kind: 'TEXT', ...(unlabelledOnly && { channelId: null, sourcePlaces: { isEmpty: true } }) },
      orderBy: unlabelledOnly ? [{ createdAt: 'asc' }, { seq: 'asc' }] : { seq: 'asc' },
      select: { body: true },
    })
    return first ? openJson<{ text: string }>(first.body).text : null
  },
  replyLabel: (conversationId, turnId) => prisma.conversationMessage.findFirst({
    where: { conversationId, turnId, role: 'AGENT', kind: 'TEXT' }, orderBy: { createdAt: 'desc' }, select: { sourcePlaces: true, channelId: true },
  }),
}

export async function titleSources(
  conversation: { id: string; home: string }, reply: string, turnId: string | undefined, deps: TitleSourceDeps = live,
): Promise<{ ask: string; reply: string } | null> {
  const cut = conversation.home !== 'TASK'
  const ask = await deps.firstAsk(conversation.id, cut)
  if (ask === null) return null
  if (!cut) return { ask, reply }
  const label = turnId ? await deps.replyLabel(conversation.id, turnId) : null
  const usable = label !== null && label.channelId === null && label.sourcePlaces.length === 0
  return { ask, reply: usable ? reply : '' }
}
