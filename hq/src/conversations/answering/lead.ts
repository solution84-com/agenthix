/**
 * The lead's choice of who answers (the unit's collaboration spec, section 7), on the light model: none, one or several
 * of the conversation's agents, or one line asking. It reads only the messages it is deciding about, each one the part
 * the turn answers in may be given, and the agents' names, handles and roles: nothing of any place, no summary, no
 * memory. It stays silent unless a message asks agents for something.
 *
 * Its call is billed to the conversation's home and attributed to the person whose messages it reads. It is resolved as
 * the light model is (`listener`: its own branch and short list of fast models) and recorded under a purpose of its
 * own, `lead`, so a conversation's decisions are counted apart from voice's listening. No light model reached, a call that fails or runs out of
 * time, or an answer it cannot read: the conversation's own agent answers, as it would today, so the person's message
 * is never left unanswered by a fault.
 */
import { prisma } from 'wasp/server'
import type { ConversationHomeRef, ModelAdapter, ResolvedAccess } from '../contract'
import type { PartFilter } from '../members/parts'
import { openJson } from '../sealing'
import { talkingRequest } from '../access/talkingModel'
import { resolve } from '../../routing/resolver'
import { hqCallAccess } from '../../routing/reaching'
import { costingOf } from '../../billing/costing'
import { readLeadVerdict, type AnsweringAgent, type LeadVerdict } from './plan'

/** How long the lead may take to decide; then the conversation's agent answers. */
export const LEAD_WAIT_MS = 10_000

export function leadInstructions(agents: readonly AnsweringAgent[]): string {
  const roster = agents.map(a => `- @${a.handle}: ${a.name}${a.role ? `, ${a.role}` : ''}`).join('\n')
  return [
    'You decide which agents in a group chat answer the latest message. Several people are in the chat; the agents are:',
    roster,
    'Answer with one JSON object and nothing else:',
    '- {"answer": []} when the message is not for an agent: people talking to each other ("Mia, what do you think?"), thanks, or chat.',
    '- {"answer": ["handle"]} with the agent, or agents in the order they should answer, when it asks agents for something ("Can someone check why checkout is slow?"). Pick by role; when any would do, the first.',
    '- {"ask": "<one short line>"} only when you cannot tell whether it is for an agent, offering to help ("Want me to look into that?").',
    'Stay silent unless a message asks agents for something.',
  ].join('\n')
}

/** The ledger's row for the lead's call: the light model's costing, under the lead's own purpose. */
export function leadCosting<C extends { purpose: string }>(costing: C): C & { purpose: 'lead' } {
  return { ...costing, purpose: 'lead' }
}

export type LeadDeps = { model: Pick<ModelAdapter, 'complete'> }

/** The light model's access for this conversation's lead, billed to the home and attributed to the asker. */
async function leadAccess(ref: ConversationHomeRef, askerId: string | null): Promise<ResolvedAccess | null> {
  const req = await talkingRequest(ref, askerId, 'listener')
  const answer = await resolve(req)
  if (!answer.ok) return null
  const access = await hqCallAccess(answer.resolution)
  return access ? { ...access, costing: leadCosting(costingOf(answer.resolution, req)) } : null
}

/** The words of the messages it decides about, each one this part may be given. */
async function wordsOf(inputIds: readonly string[], part: PartFilter): Promise<string> {
  const rows = await prisma.conversationMessage.findMany({
    where: { id: { in: [...inputIds] }, role: 'PERSON', kind: 'TEXT' }, orderBy: { createdAt: 'asc' },
    select: { body: true, sourcePlaces: true, channelId: true, role: true, authorId: true },
  })
  return rows.filter(r => part.sees(r)).map(r => openJson<{ text?: string }>(r.body).text ?? '').filter(t => t.trim() !== '').join('\n')
}

/** The lead's verdict, or null when it could not decide (the caller's fallback then answers). */
export async function askLead(
  deps: LeadDeps, ref: ConversationHomeRef, askerId: string | null, agents: readonly AnsweringAgent[],
  inputIds: readonly string[], part: PartFilter, signal?: AbortSignal,
): Promise<LeadVerdict | null> {
  const words = await wordsOf(inputIds, part)
  if (words === '') return { kind: 'agents', ids: [] }
  const access = await leadAccess(ref, askerId)
  if (!access) return null
  const timeout = AbortSignal.timeout(LEAD_WAIT_MS)
  try {
    const { text } = await deps.model.complete({
      access,
      system: [{ text: leadInstructions(agents) }],
      messages: [{ role: 'user', content: words }],
      cacheKey: ref.id,
      maxOutputTokens: 200,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    return readLeadVerdict(text, agents)
  } catch {
    return null
  }
}
