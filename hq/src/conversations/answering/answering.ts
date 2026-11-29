/**
 * Who answers a claimed turn (the unit's collaboration spec, section 7), decided once the turn holds the conversation
 * and before anything is said: the agent it runs as, the agents after it (floor.ts), or nobody, in which case the turn
 * ends with nothing written. The decision is plan.ts; the lead's call lead.ts.
 *
 * In a task's conversation, and for a report or a continuation, the turn runs as it
 * would today, as the conversation's agent.
 *
 * Several agents answer one after another only in the main conversation. In a place's channel or a Private channel
 * only the first answers: what a later turn writes through other writers is put in its part by the messages it took
 * (store/routing.ts `partOfTurn`), and a later turn took none, so it would be put in the main conversation.
 */
import { prisma } from 'wasp/server'
import { mentionedHandles } from '@agenthix/core'
import type { AppendMessage, ModelAdapter } from '../contract'
import type { ClaimedTurn, TurnConversation } from '../coordinator/claim'
import type { ConversationEvents } from '../coordinator/events'
import type { TurnOutcome } from '../coordinator/turn'
import type { TurnRecord } from '../coordinator/turnRecord'
import type { PartFilter } from '../members/parts'
import { isPersonIn } from '../members/reading'
import { openJson } from '../sealing'
import { planAnswer, type AnsweringAgent } from './plan'
import { askLead } from './lead'
import { handFloorIn } from './floor'
import { noteOrganisationModels } from './organisationModels'

export type AnsweringDeps = {
  model: Pick<ModelAdapter, 'complete'>
  appendMessage: AppendMessage
  events: Pick<ConversationEvents, 'message'>
  record: Pick<TurnRecord, 'finish'>
  part(conversation: TurnConversation, channelId: string | null): Promise<PartFilter>
  now(): Date
}

export type Answering = { kind: 'answer'; claimed: ClaimedTurn } | { kind: 'none'; outcome: TurnOutcome }

const AGENT = { id: true, name: true, handle: true, role: true } as const

/** The conversation's agents: its own agent first, then its agent members in the order they joined. */
export async function conversationAgents(conversation: Pick<TurnConversation, 'id' | 'agentId'>): Promise<AnsweringAgent[]> {
  const members = await prisma.conversationMember.findMany({
    where: { conversationId: conversation.id, agentId: { not: null } }, orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    select: { agent: { select: AGENT } },
  })
  const own = conversation.agentId ? await prisma.agent.findUnique({ where: { id: conversation.agentId }, select: AGENT }) : null
  const all = [...(own ? [own] : []), ...members.flatMap(m => (m.agent ? [m.agent] : []))]
  return all.filter((a, i) => all.findIndex(b => b.id === a.id) === i)
}

/** The words of the messages a turn takes, oldest first; an answer on an approval card, or a message of files alone, has none. */
async function wordsOfInputs(inputIds: readonly string[]): Promise<{ texts: string[]; wordless: boolean }> {
  const rows = await prisma.conversationMessage.findMany({
    where: { id: { in: [...inputIds] } }, orderBy: { createdAt: 'asc' }, select: { kind: true, body: true },
  })
  const texts = rows.map(r => (r.kind === 'TEXT' ? openJson<{ text?: string }>(r.body).text ?? '' : ''))
  return { texts, wordless: texts.some(t => t.trim() === '') }
}

/** The agents the words mention that are in the conversation, in the order first written. */
function mentionedIn(texts: readonly string[], agents: readonly AnsweringAgent[]): string[] {
  const byHandle = new Map(agents.map(a => [a.handle.toLowerCase(), a.id]))
  const ids: string[] = []
  for (const text of texts) {
    for (const handle of mentionedHandles(text)) {
      const id = byHandle.get(handle)
      if (id && !ids.includes(id)) ids.push(id)
    }
  }
  return ids
}

async function nobody(claimed: ClaimedTurn, deps: AnsweringDeps): Promise<Answering> {
  await deps.record.finish(claimed.turnId, { state: 'COMPLETED', usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, error: null, at: deps.now() })
  return { kind: 'none', outcome: { state: 'COMPLETED', error: null, text: '' } }
}

/** The turn as the agent that answers it, recorded on the turn's row. */
async function asAgent(claimed: ClaimedTurn, agentId: string): Promise<Answering> {
  if (claimed.conversation.agentId !== agentId) await prisma.inferenceTurn.update({ where: { id: claimed.turnId }, data: { agentId } })
  return { kind: 'answer', claimed: { ...claimed, conversation: { ...claimed.conversation, agentId } } }
}

export async function answeringFor(claimed: ClaimedTurn, deps: AnsweringDeps): Promise<Answering> {
  const { conversation } = claimed
  if (conversation.home === 'TASK') return { kind: 'answer', claimed }
  const line = await noteOrganisationModels(conversation, deps.appendMessage)
  if (line) deps.events.message(conversation.id, line)
  if (claimed.trigger !== 'MESSAGE') return { kind: 'answer', claimed }

  const agents = await conversationAgents(conversation)
  // A later agent's turn: still in the conversation, it answers; gone meanwhile, nobody does.
  // So does one whose person has left it meanwhile: nobody answers for someone no longer in it (rule 22).
  if (claimed.floorAgentId) {
    const stays = agents.some(a => a.id === claimed.floorAgentId) && !!claimed.actingUserId && (await isPersonIn(conversation.id, claimed.actingUserId))
    return stays ? asAgent(claimed, claimed.floorAgentId) : nobody(claimed, deps)
  }

  const channelId = claimed.channelId ?? null
  const part = await deps.part(conversation, channelId)
  const [inputs, row] = await Promise.all([
    wordsOfInputs(claimed.inputIds),
    prisma.conversation.findUnique({ where: { id: conversation.id }, select: { agentsAnswerOnlyWhenMentioned: true } }),
  ])
  const mentioned = mentionedIn(inputs.texts, agents)
  // An answer on an approval card, or files sent with no words, goes to the conversation's own agent, as today: there
  // is nothing for the lead to read, and it must not go unanswered.
  const plan = inputs.wordless && mentioned.length === 0 && agents.length > 0
    ? { kind: 'agents' as const, ids: [agents[0]!.id] }
    : planAnswer({ agents, mentioned, readers: part.readers.length, onlyWhenMentioned: row?.agentsAnswerOnlyWhenMentioned ?? false })
  let ids: string[]
  if (plan.kind === 'none') ids = []
  else if (plan.kind === 'agents') ids = plan.ids
  else {
    const verdict = await askLead(deps, conversation, claimed.actingUserId, agents, claimed.inputIds, part)
    if (verdict?.kind === 'ask') {
      const { message } = await deps.appendMessage({
        conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: verdict.line }, agentId: agents[0]!.id,
        turnId: claimed.turnId, alsoFrom: [], onlyFrom: true, ...(channelId && { channelId }),
      })
      deps.events.message(conversation.id, message)
      return nobody(claimed, deps)
    }
    // The lead could not decide: the conversation's own agent answers, as it would today.
    ids = verdict ? verdict.ids : [agents[0]!.id]
  }
  if (ids.length === 0) return nobody(claimed, deps)
  const [first, ...rest] = ids
  if (rest.length > 0 && channelId === null && claimed.actingUserId) {
    await handFloorIn(prisma, {
      conversationId: conversation.id, actingUserId: claimed.actingUserId, channelId, inputIds: claimed.inputIds, queuedAt: claimed.queuedAt,
    }, rest)
  }
  return asAgent(claimed, first!)
}
