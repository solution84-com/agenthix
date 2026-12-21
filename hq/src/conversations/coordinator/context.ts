/**
 * The lead's context for one turn (conversation layer spec, Context, knowledge and security; long conversations
 * spec), in four parts ordered by how often each changes, so the prefix the provider caches stays put:
 * 1. the lead's base instructions, then the agent's own and the organisation's as a run gets them from its
 *    packages — a cache breakpoint after them;
 * 2. the compaction block, once the conversation has been compacted — a breakpoint after it;
 * 3. the window: every message since the last compaction, verbatim, up to the last one this turn answers — a
 *    breakpoint at the last message before this turn's input;
 * 4. the turn block (the conversation's places, whether background work can search the web, memory, voice, what to
 *    do with cards), appended to the turn's own message.
 * Assembled once at the start of a turn: nothing in the first three parts changes within it.
 *
 * A run also gets its boundary's instructions override and the place's AGENTS.md, which live on the site's
 * disk; the lead, in hq, does not read them.
 */
import { prisma } from 'wasp/server'
import type { FoldedName } from '@agenthix/core'
import type { LeadMessage, PromptPart } from '../contract'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { othersReadPart, partFilter, type PartFilter } from '../members/parts'
import { channelWindow, labelEntries, segmentsForPart } from '../long/partSegments'
import { unionPlaces } from '../sourcePlaces'
import { byTime, othersWordsBlock, readPart, type MessageOrder } from './partRead'

export { bySeq, byTime, othersWordsBlock, readAll, readPart, type MessageOrder } from './partRead'
export { leadSystem, placeLabelOf, systemParts, systemWithBlock, type Instructions } from './contextSystem'
export { INTERRUPTED_HERE, asLead, joinedMessages, leadMessages, personAuthors, speakersOf, windowOf, type Speakers } from './contextWindow'
export { answersSpokenMessage, withTurnBlock, type VoiceBlockOptions } from './contextTurnBlock'
import { instructionsFor, systemWithBlock, type Instructions } from './contextSystem'
import { leadMessages, personAuthors, speakersOf, windowOf, type Speakers } from './contextWindow'
import { answersSpokenMessage, appendBlock, withTurnBlock } from './contextTurnBlock'
import { voiceBlockOf } from './voiceBlock'
import { memoryForTurn } from '../memory/turnMemory'
import { withMemoryBlock } from '../memory/turnBlock'
import { listeningSession } from '../voice/registry'
import type { OpenedSegment } from '../long/block'
import { readSegments } from '../long/segments'
import { awaitingCardsWhere, type ClaimedTurn, type TurnConversation } from './claim'
import { placesForLead, placesReaderOf, placesTurnBlock, type PlacesForLead } from '../lead/placesBlock'
import { asActedIn } from '../tools/turnPlace'
import { backgroundSearchFor, webSearchTurnBlock, type BackgroundSearch } from '../lead/webSearchBlock'
import { usernames } from '../../projects/onBehalfOfOperations'
import { contextPlaces } from './contextPlaces'

export interface LeadContext {
  system: PromptPart[]
  messages: LeadMessage[]
  /** The last message before this turn's input: the end of what the provider may cache from the last turn. */
  cacheAfterMessage?: number
  /**
   * The turn answers a spoken message under the voice turn block (`voiceBridge`): its model may hold the turn open
   * with keep_listening (keepListening.ts), and its first step reasons as little as it can.
   */
  spokenMessage?: boolean
  /** The voice turn block asked the reply for a `[tone: …]` tag (Tone on): the turn takes it out (lead/toneTag.ts). */
  toneTag?: boolean
  /** The messages the window gave the model, by id: what the reply's source places are drawn from (contextPlaces.ts). */
  readIds?: readonly string[]
  /** The source places of everything put in the context (adr-0206), once assembled: the reply carries them. */
  sourcePlaces?: readonly string[]
}

export async function awaitingCardIds(conversationId: string): Promise<Set<string>> {
  const rows = await prisma.conversationMessage.findMany({ where: awaitingCardsWhere(conversationId), select: { id: true } })
  return new Set(rows.map(r => r.id))
}

export type ContextTurn = Pick<ClaimedTurn, 'turnId' | 'trigger' | 'actingUserId' | 'inputIds' | 'continuations' | 'channelId'>

/** What a turn's context is built from, once read: the turn builds it here, and so do the model checks (__modelchecks__). */
export interface ContextParts {
  instructions: Instructions
  segments: readonly OpenedSegment[]
  history: readonly ConversationMessageView[]
  awaiting: ReadonlySet<string>
  turn: Pick<ContextTurn, 'trigger' | 'inputIds' | 'continuations'>
  /** The memory block the probe found, or none. */
  memory: string | null
  places: PlacesForLead | null
  /** What background work started from this turn could do with web search; none for a turn that starts no work. */
  webSearch?: BackgroundSearch | null
  /**
   * The person listening to this turn (voice), or none. `wentOnAfterHold`: they went on after a turn held open;
   * `adaptiveVoice`: their own setting (on unless they turned it off), read while the voice turn block is on.
   */
  listening: { trailedOff: boolean; wentOnAfter: string | null; wentOnAfterHold?: boolean; adaptiveVoice?: boolean; toneOn?: boolean } | null
  /** Who said what, when several people share the conversation. */
  speakers?: Speakers
  /**
   * The window when it is not simply `history` after the segments: a channel's part reads its own messages and the
   * main conversation's after the main segments, in time order (`order`).
   */
  window?: readonly ConversationMessageView[]
  order?: MessageOrder
  /** The person this turn answers, where others read its part too: what anyone else wrote is theirs, not a request. */
  answering?: string | null
}

export function contextFrom(parts: ContextParts): LeadContext {
  const { instructions, segments, history, awaiting, turn, memory, places, webSearch, listening, speakers } = parts
  const system = systemWithBlock(instructions, segments)
  const messages = leadMessages(parts.window ?? windowOf(history, segments), turn.inputIds, awaiting, instructions.agentName, speakers, parts.order)
  const voiceBlock = voiceBlockOf(instructions.featuresOn, listening)
  const withTurn = withTurnBlock(
    messages.messages, history, turn, listening !== null, listening?.trailedOff ?? false, listening?.wentOnAfter ?? null, voiceBlock,
    instructions.othersRead === true,
  )
  // The places, re-checked every turn (P6), go after the cached prefix like memory does.
  const withPlaces = places ? appendBlock(withTurn, placesTurnBlock(places)) : withTurn
  const withSearch = webSearch ? appendBlock(withPlaces, webSearchTurnBlock(webSearch)) : withPlaces
  const withOthers = parts.answering ? appendBlock(withSearch, othersWordsBlock(parts.answering)) : withSearch
  return {
    system,
    messages: withMemoryBlock(withOthers, memory),
    cacheAfterMessage: messages.cacheAfter,
    readIds: messages.readIds,
    ...(voiceBlock && !voiceBlock.listener && listening && answersSpokenMessage(history, turn) ? { spokenMessage: true } : {}),
    ...(listening && voiceBlock?.toneTag && { toneTag: true }),
  }
}

/** The holder's Adaptive voice: on unless they turned it off in their voice settings. */
async function adaptiveVoiceOf(userId: string): Promise<boolean> {
  const row = await prisma.userSettings.findUnique({ where: { userId }, select: { adaptiveVoice: true } })
  return row?.adaptiveVoice ?? true
}

/** The people a shared part's messages are named by: everyone who wrote in what the turn reads, even one alone. */
async function speakersIn(history: readonly ConversationMessageView[], part: PartFilter): Promise<Speakers | undefined> {
  if (!othersReadPart(part)) return speakersOf(history)
  const authors = personAuthors(history)
  return authors.length > 0 ? usernames(authors) : undefined
}

export async function assembleContext(
  conversation: TurnConversation,
  agentId: string,
  turn: ContextTurn,
  foldedTools: readonly FoldedName[] = [],
  given?: PartFilter,
): Promise<LeadContext> {
  // Everything below is read for one part: the main conversation, or the channel this turn answers in (adr-0206).
  const part = given ?? await partFilter(conversation, turn.channelId ?? null)
  const [stored, read, awaiting] = await Promise.all([
    readSegments(conversation.id),
    readPart(conversation.id, part),
    awaitingCardIds(conversation.id),
  ])
  const segments = await segmentsForPart(conversation, stored, part)
  const history = [...read.main, ...read.own]
  const mainWindow = windowOf(read.main, stored.filter(s => !s.channelId))
  const window = part.channelId ? [...mainWindow, ...channelWindow(read.own, stored, part.channelId)] : mainWindow
  const shared = othersReadPart(part)
  const instructions = { ...(await instructionsFor(await asActedIn(conversation, turn.actingUserId), agentId)), foldedTools, ...(shared && { othersRead: true }) }
  // What memory the probe found goes with the turn's own message, after the cached prefix.
  // A report turn presents results and starts no work, so it is not told of web search.
  // The places a person added (adr-0152) are that person's list: where others read the part, it is not put before them.
  const [memory, places, webSearch] = await Promise.all([
    memoryForTurn({ conversation, agentId, turn, history }),
    shared ? null : placesForLead(conversation.id, placesReaderOf(part)),
    turn.trigger === 'REPORT' ? null : asActedIn(conversation, turn.actingUserId).then(c => backgroundSearchFor(c, agentId, turn.actingUserId)),
  ])
  const session = turn.channelId ? null : listeningSession(conversation.id, turn)
  const listening = session && instructions.featuresOn?.some(f => f === 'voiceBridge' || f === 'voiceListener')
    ? {
      trailedOff: session.trailedOff, wentOnAfter: session.wentOnAfter, wentOnAfterHold: session.wentOnAfterHold,
      adaptiveVoice: await adaptiveVoiceOf(session.holderId), toneOn: session.tone.on,
    }
    : session
  const speakers = await speakersIn(history, part)
  const answering = shared && turn.actingUserId ? speakers?.get(turn.actingUserId) ?? (await usernames([turn.actingUserId])).get(turn.actingUserId) ?? null : null
  const context = contextFrom({
    instructions, segments, history, awaiting, turn, memory, places, webSearch, listening, speakers, window,
    ...(part.channelId ? { order: byTime } : {}), answering,
  })
  const drawn = await contextPlaces(conversation.id, context.readIds ?? [], segments)
  if (part.all) return { ...context, sourcePlaces: drawn }
  // An entry kept before labels is read as its operation's, its message's or the home's (partSegments.ts): the
  // reply that was shown it carries that too.
  const shown = await labelEntries(conversation.id, segments.flatMap(s => s.ledgerHead))
  return { ...context, sourcePlaces: unionPlaces(drawn, ...shown.map(l => l.sourcePlaces)) }
}
