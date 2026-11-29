/**
 * Compaction in segments (long conversations spec): due when the context the part's last turn sent passed the high
 * mark of the model's window; carried out at the start of a turn, before its first model call, or when the person
 * presses *Summarise now* — never within a turn. It folds the window's messages older than the low mark into one
 * new segment, written once from those verbatim messages and never touched again, with the ledger head as it
 * stands; then a SUMMARISED message goes into the record with the span, the brief and what the ledger kept.
 *
 * Outside a task's conversation, a fold writes **one segment per set of source places** (adr-0206; the unit's
 * collaboration spec, section 6: summaries are kept per source place), all over the same span, so no segment mixes
 * what different readers may see. Each is summarised by a call of its own that is given only its own messages, the
 * earlier segments whose places are among its own, and the ledger entries whose places are; and each is labelled
 * with exactly its places.
 *
 * **Each part is compacted on its own** (the unit's collaboration spec, section 6): the main conversation, or one
 * channel. A channel's fold reads only that channel's messages and numbers, is given only that channel's earlier
 * segments and ledger entries, and writes segments and a marker in that channel: nothing of the main conversation or
 * another channel goes into it, and it is never given to a turn of another part (partSegments.ts). Due is measured on
 * the part's own turns (turnParts.ts).
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { unionPlaces, type PlaceValue } from '../sourcePlaces'
import type { Compactor, ContextWindowOf, ModelAdapter, ResolvedAccess, TurnUsage } from '../contract'
import { COMPACT_HIGH_MARK, COMPACT_LOW_MARK, type ConversationMessageView } from '../../shared/conversations/protocol'
import { sealText } from '../sealing'
import { appendMessageIn } from '../store/messages'
import { asLead, awaitingCardIds, joinedMessages, leadSystem, readAll, speakersOf, windowOf } from '../coordinator/context'
import type { ConversationEvents } from '../coordinator/events'
import { foldRange, type FoldRange, type WindowMessage } from './fold'
import { boundedHead, entryText, type KeptEntry } from './ledgerHead'
import type { Ledger } from './ledger'
import { readSegments } from './segments'
import { parseSummariserAnswer, summariserRequest } from './summariser'
import { estimateTokens } from './windows'
import { leadAgentId } from '../taskThread/lead'
import { readPartMessages } from '../store/messages'
import type { PartFilter } from '../members/parts'
import { partFilter } from '../members/parts'
import { withCommentCopies } from '../../comments/turnCopies'
import { groupsOf, pastForGroup, type FoldGroup } from './foldGroups'
import { lastTurnOfPart } from './turnParts'
import { channelFoldWorthIt, channelKeep, mainWindowTokens } from './channelBudget'

export { foldGroups, pastForGroup, type FoldGroup } from './foldGroups'

export interface CompactorDeps {
  model: ModelAdapter
  ledger: Ledger
  events: Pick<ConversationEvents, 'message'>
  contextWindowOf: ContextWindowOf
}

export interface CompactOptions {
  /** A turn's own input: it stays verbatim, after the fold. */
  inputIds?: readonly string[]
  signal?: AbortSignal
  /** Called once there is something to fold, before the summariser is asked: *Summarise now* returns there. */
  onFold?: () => void
  /** The part to fold: a channel of the conversation, or null (absent) for the main conversation. */
  channelId?: string | null
}

export interface Compacted { segmentId: string; message: ConversationMessageView; usage: TurnUsage }

export interface SegmentCompactor extends Compactor {
  /** Whether the part's last turn sent more than the high mark; `channelId` null (absent) is the main conversation. */
  due(conversationId: string, model: string, channelId?: string | null): Promise<boolean>
  compact(conversationId: string, access: ResolvedAccess, reason: 'marks' | 'person', options?: CompactOptions): Promise<Compacted | null>
}

const SUMMARISER_TIMEOUT_MS = 180_000

function sized(message: ConversationMessageView): WindowMessage {
  const lead = asLead(message)
  const base = { seq: message.seq, createdAt: message.createdAt }
  if (!lead || lead.role === 'tool') return { ...base, tokens: 0, side: null }
  return { ...base, tokens: estimateTokens(lead.content), side: lead.role }
}

/** A person's message no turn has taken, or a card still awaiting one: it waits after the fold. */
function waiting(message: ConversationMessageView, awaiting: ReadonlySet<string>, inputIds: readonly string[]): boolean {
  if (inputIds.includes(message.id) || awaiting.has(message.id)) return true
  return message.role === 'PERSON' && message.turnId === null && message.queueState !== 'CANCELLED'
    && (message.kind === 'TEXT' || message.kind === 'APPROVAL_ANSWER')
}

/** What the ledger kept from the span: the entries the head holds that came from it. */
function keptFrom(head: readonly KeptEntry[], range: FoldRange, sinceAt: string | null): string[] {
  return head
    .filter(e => e.sourceSeq !== undefined
      ? e.sourceSeq >= range.firstSeq && e.sourceSeq <= range.lastSeq
      : (sinceAt === null || e.at > sinceAt) && e.at <= range.lastAt)
    .map(entryText)
}

/** The places of the main conversation's messages a fold takes in (a task's conversation, which is one part). */
async function foldedPlaces(tx: Prisma.TransactionClient, conversationId: string, seqs: readonly number[]): Promise<PlaceValue[]> {
  const rows = await tx.conversationMessage.findMany({ where: { conversationId, channelId: null, seq: { in: [...seqs] } }, select: { sourcePlaces: true } })
  return unionPlaces(...rows.map(r => r.sourcePlaces))
}

/**
 * Every message of one part, whoever may read it: a fold takes all of them, and labels what it writes. `channelId`
 * null is the main conversation.
 */
const everyIn = (channelId: string | null): PartFilter => ({ all: false, channelId, readers: [], sees: r => r.channelId === channelId, seesPlaces: async () => false })

export function createCompactor(deps: CompactorDeps): SegmentCompactor {
  return {
    async due(conversationId, model, channelId = null) {
      const latest = await prisma.conversationSegment.findFirst({ where: { conversationId, channelId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } })
      // Only a turn of this part that ended after its latest compaction measures the part's context as it is now.
      const last = await lastTurnOfPart(conversationId, channelId, { contextTokens: { gt: 0 }, endedAt: latest ? { gt: latest.createdAt } : { not: null } }, 'endedAt')
      return !!last && last.contextTokens > COMPACT_HIGH_MARK * deps.contextWindowOf(model)
    },

    async compact(conversationId, access, reason, options = {}) {
      const conversation = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { agentId: true, home: true, projectId: true, taskId: true } })
      const agentId = conversation ? await leadAgentId(conversation) : null
      if (!conversation || !agentId) return null
      const cut = conversation.home !== 'TASK'
      const channelId = options.channelId ?? null
      // A task's conversation has one part; a channel nobody reads (gone, or another conversation's) has nothing to fold.
      if (channelId !== null && !cut) return null
      const part = channelId === null ? null : await partFilter({ id: conversationId, home: conversation.home }, channelId)
      const readers = part?.readers ?? []
      if (part && readers.length === 0) return null
      const readHistory = async () => {
        if (!cut) return readAll(conversationId)
        const read = await readPartMessages(conversationId, everyIn(channelId))
        return withCommentCopies(channelId === null ? read.main : read.own)
      }
      const [stored, history, awaiting] = await Promise.all([readSegments(conversationId), readHistory(), awaitingCardIds(conversationId)])
      const segments = stored.filter(s => (s.channelId ?? null) === channelId)
      const window = windowOf(history, segments).sort((a, b) => a.seq - b.seq)
      const inputIds = options.inputIds ?? []
      const stopAtSeq = window.find(m => waiting(m, awaiting, inputIds))?.seq
      const sizes = window.map(sized)
      const windowTokens = deps.contextWindowOf(access.model)
      // A channel's turn also reads the main conversation's window: the channel keeps only what fits after it
      // (channelBudget.ts). Nothing of the main conversation is folded here.
      const low = part ? channelKeep(windowTokens, await mainWindowTokens(conversationId, part, stored, m => sized(m).tokens)) : COMPACT_LOW_MARK * windowTokens
      // Pressed by the person: what fits under the low mark is kept, but never all of what there is.
      const total = sizes.reduce((sum, m) => sum + m.tokens, 0)
      const range = foldRange(sizes, reason === 'marks' ? low : Math.min(low, COMPACT_LOW_MARK * total), stopAtSeq)
      if (!range) return null
      if (part && reason === 'marks') {
        const folded = new Set(range.seqs)
        if (!channelFoldWorthIt(windowTokens, sizes.filter(m => folded.has(m.seq)).reduce((sum, m) => sum + m.tokens, 0))) return null
      }
      options.onFold?.()

      const head = boundedHead(await deps.ledger.entries(conversationId))
      const previous = segments[segments.length - 1]
      const previousLastSeq = segments.reduce((last, s) => Math.max(last, s.lastSeq), 0)
      const signal = options.signal ?? AbortSignal.timeout(SUMMARISER_TIMEOUT_MS)
      const speakers = await speakersOf(history)

      // In a task's conversation one group, the whole fold; otherwise one per set of source places.
      const groups: Array<FoldGroup | null> = cut
        ? await groupsOf(conversationId, range.seqs, channelId, readers)
        : [null]
      const summaries: Array<{ group: FoldGroup | null; brief: string; summary: string; head: KeptEntry[]; ledgerKept: string[] }> = []
      let usage: TurnUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
      for (const group of groups) {
        const folded = joinedMessages(window.filter(m => (group ? group.seqs : range.seqs).includes(m.seq)), speakers)
        // Nothing the lead reads in this group: nothing to summarise, and no segment for it.
        if (folded.length === 0) continue
        const past = group ? await pastForGroup(conversationId, group, segments, head, undefined, channelId) : { segments, head }
        const system = await leadSystem(conversation, agentId, past.segments)
        const answer = await deps.model.complete(summariserRequest({ access, system, folded, conversationId, signal }))
        const { brief, summary } = parseSummariserAnswer(answer.text)
        usage = {
          inputTokens: usage.inputTokens + answer.usage.inputTokens, outputTokens: usage.outputTokens + answer.usage.outputTokens,
          cacheReadTokens: usage.cacheReadTokens + answer.usage.cacheReadTokens, cacheWriteTokens: usage.cacheWriteTokens + answer.usage.cacheWriteTokens,
        }
        summaries.push({ group, brief, summary, head: past.head, ledgerKept: keptFrom(past.head, range, previous?.lastAt ?? null) })
      }
      if (summaries.length === 0) return null

      const written = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
        // Another compaction got there first: its segment stands, and this one is not written over it.
        const newest = await tx.conversationSegment.findFirst({ where: { conversationId, channelId }, orderBy: { lastSeq: 'desc' }, select: { lastSeq: true } })
        if ((newest?.lastSeq ?? 0) !== previousLastSeq) return null
        const out: Array<{ segmentId: string; message: ConversationMessageView }> = []
        for (const one of summaries) {
          // It carries every place its messages came from (adr-0206), and so does the line that says it was written.
          const sourcePlaces = one.group ? one.group.places : await foldedPlaces(tx, conversationId, range.seqs)
          const segment = await tx.conversationSegment.create({
            data: {
              conversationId,
              firstSeq: range.firstSeq,
              lastSeq: range.lastSeq,
              firstAt: new Date(range.firstAt),
              lastAt: new Date(range.lastAt),
              brief: sealText(one.brief),
              summary: sealText(one.summary),
              ledgerHead: one.head.map(e => ({ ...e, text: sealText(e.text) })),
              sourcePlaces,
              channelId,
            },
            select: { id: true },
          })
          const { message } = await appendMessageIn(tx, {
            conversationId, role: 'PLATFORM', kind: 'SUMMARISED',
            body: { brief: one.brief, summary: one.summary, firstSeq: range.firstSeq, lastSeq: range.lastSeq, segmentId: segment.id, ledgerKept: one.ledgerKept },
            alsoFrom: sourcePlaces,
            // A group's marker carries exactly its group's places, as its segment does.
            ...(one.group && { onlyFrom: true }),
            // A channel's marker is written in that channel, numbered as its own.
            ...(channelId !== null && { channelId }),
          })
          out.push({ segmentId: segment.id, message })
        }
        return out
      })
      if (!written || written.length === 0) return null
      for (const one of written) deps.events.message(conversationId, one.message)
      return { ...written[0]!, usage }
    },
  }
}
