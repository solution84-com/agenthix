/**
 * The line saying a conversation now answers on the organisation's models (adr-0218; the unit's collaboration spec,
 * *Which model answers*): a person's own model plan serves only a conversation they alone are in, so once someone
 * else is in a conversation homed in their space, its talk and work run on the organisation's providers. The resolver
 * refuses the plan there (`routing/decide.ts`, `othersIn`); this writes, once per conversation and to everyone in it,
 * the quiet line saying so. It names the agents and the people who can read, and nothing of what was said.
 *
 * Written only where it is true that something changed: a conversation homed in a person's space whose person has a
 * plan of their own. The mark on the conversation makes it once, whoever's turn finds it first.
 */
import { prisma } from 'wasp/server'
import type { AppendMessage, ConversationHomeRef } from '../contract'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { othersRead, peopleIn } from '../members/reading'
import { usernames } from '../../projects/onBehalfOfOperations'

/** How many names the line gives before "and n more". */
const NAMED = 3

/** "Mia", "Mia and Leo", "Mia, Leo, Ana and 2 more". */
export function namesLine(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length > NAMED) return `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more`
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** *Kernel now answers on the organisation's models, since Mia can read this.* */
export function organisationModelsLine(agents: readonly string[], readers: readonly string[]): string {
  const who = agents.length > 0 ? namesLine(agents) : 'Agents'
  const verb = agents.length === 1 ? 'answers' : 'answer'
  return `${who} now ${verb} on the organisation's models, since ${namesLine(readers)} can read this.`
}

async function hasOwnPlan(userId: string): Promise<boolean> {
  const plan = await prisma.aiProvider.findFirst({
    where: { ownerUserId: userId, credentialKind: 'subscription', termsAcceptedAt: { not: null } }, select: { id: true },
  })
  return plan !== null
}

async function agentNames(conversation: Pick<ConversationHomeRef, 'id' | 'agentId'>): Promise<string[]> {
  const rows = await prisma.conversationMember.findMany({ where: { conversationId: conversation.id, agentId: { not: null } }, select: { agentId: true } })
  const ids = [...new Set([conversation.agentId, ...rows.map(r => r.agentId)].filter((id): id is string => !!id))]
  if (ids.length === 0) return []
  const agents = await prisma.agent.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
  const byId = new Map(agents.map(a => [a.id, a.name]))
  return ids.flatMap(id => (byId.has(id) ? [byId.get(id)!] : []))
}

/**
 * Writes the line once, when this conversation's home is a person's space, that person has a plan of their own, and
 * someone else is now in it. Returns the line written, or null when nothing was.
 */
export async function noteOrganisationModels(
  conversation: Pick<ConversationHomeRef, 'id' | 'home' | 'openedById' | 'agentId'>, appendMessage: AppendMessage,
): Promise<ConversationMessageView | null> {
  if (conversation.home !== 'PERSON') return null
  // The line is about who reads, so it follows the head count; the resolver also refuses the plan after a comment
  // others see was sent (routing/snapshot.ts, `ownPlanDecision`), which this line does not speak of.
  if (!(await othersRead(conversation.id))) return null
  const owner = conversation.openedById
  if (!(await hasOwnPlan(owner))) return null
  // The mark first, conditionally: two turns finding it at once write one line.
  const { count } = await prisma.conversation.updateMany({
    where: { id: conversation.id, organisationModelsNotedAt: null }, data: { organisationModelsNotedAt: new Date() },
  })
  if (count !== 1) return null
  const readers = (await peopleIn(conversation.id)).filter(id => id !== owner)
  const names = await usernames(readers)
  const text = organisationModelsLine(await agentNames(conversation), readers.map(id => names.get(id) ?? 'someone else'))
  // No source place: it says only who is in the conversation, which every member sees.
  const { message } = await appendMessage({ conversationId: conversation.id, role: 'PLATFORM', kind: 'NOTICE', body: { text }, alsoFrom: [], onlyFrom: true })
  return message
}
