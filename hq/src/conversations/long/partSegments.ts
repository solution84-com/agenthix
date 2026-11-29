/**
 * The folded past as one part may be given it (adr-0206; the unit's collaboration spec, section 6: summaries are kept
 * per source place, so an answer never draws on a place its readers cannot access). A segment is given to a turn, a
 * tool or a summariser only if every reader of the part can access every place it folds; the ledger head stored with
 * it, and the ledger itself, are cut entry by entry the same way.
 */
import { prisma } from 'wasp/server'
import type { PartFilter } from '../members/parts'
import { homePlace, type HomeFacts } from '../sourcePlaces'
import type { OpenedSegment } from './block'
import type { KeptEntry } from './ledgerHead'

export type LabelledEntry = { entry: KeptEntry; sourcePlaces: readonly string[]; channelId: string | null }

export interface LedgerLabelDeps {
  operations(conversationId: string, ids: readonly string[]): Promise<Array<{ id: string; sourcePlaces: string[]; channelId: string | null }>>
  mainMessages(conversationId: string, seqs: readonly number[]): Promise<Array<{ seq: number; sourcePlaces: string[] }>>
  home(conversationId: string): Promise<HomeFacts | null>
}

const live: LedgerLabelDeps = {
  operations: (conversationId, ids) => prisma.operation.findMany({ where: { conversationId, id: { in: [...ids] } }, select: { id: true, sourcePlaces: true, channelId: true } }),
  mainMessages: (conversationId, seqs) => prisma.conversationMessage.findMany({ where: { conversationId, channelId: null, seq: { in: [...seqs] } }, select: { seq: true, sourcePlaces: true } }),
  home: conversationId => prisma.conversation.findUnique({ where: { id: conversationId }, select: { home: true, projectId: true, openedById: true } }),
}

/** A label no reader has: what an entry carries when hq cannot say where it came from. */
const UNKNOWN = ['unknown:'] as const

/**
 * Each entry with its label. One kept with a label carries it. One kept before labels is its operation's, else its
 * message's, else the home's (what hq wrote on every record then); when even that cannot be read, nobody's.
 */
export async function labelEntries(conversationId: string, entries: readonly KeptEntry[], deps: LedgerLabelDeps = live): Promise<LabelledEntry[]> {
  const bare = entries.filter(e => !e.places)
  const operationIds = [...new Set(bare.flatMap(e => (e.operationId ? [e.operationId] : [])))]
  const seqs = [...new Set(bare.flatMap(e => (!e.operationId && e.sourceSeq !== undefined ? [e.sourceSeq] : [])))]
  type OperationLabel = Awaited<ReturnType<LedgerLabelDeps['operations']>>[number]
  type MessageLabel = Awaited<ReturnType<LedgerLabelDeps['mainMessages']>>[number]
  const operations: OperationLabel[] = operationIds.length > 0 ? await deps.operations(conversationId, operationIds) : []
  const messages: MessageLabel[] = seqs.length > 0 ? await deps.mainMessages(conversationId, seqs) : []
  const home = bare.length > 0 ? await deps.home(conversationId) : null
  const byOperation = new Map<string, OperationLabel>(operations.map(o => [o.id, o]))
  const bySeq = new Map<number, MessageLabel>(messages.map(m => [m.seq, m]))
  let homeLabel: readonly string[] = UNKNOWN
  try { if (home) homeLabel = [homePlace(home)] } catch { homeLabel = UNKNOWN }
  return entries.map(entry => {
    if (entry.places) return { entry, sourcePlaces: entry.places, channelId: entry.channel ?? null }
    if (entry.operationId) {
      const operation = byOperation.get(entry.operationId)
      // Its operation is gone (deleted with its place): the entry is nobody's to read.
      return operation ? { entry, sourcePlaces: operation.sourcePlaces, channelId: operation.channelId } : { entry, sourcePlaces: UNKNOWN, channelId: null }
    }
    const message = entry.sourceSeq !== undefined ? bySeq.get(entry.sourceSeq) : undefined
    return { entry, sourcePlaces: message ? message.sourcePlaces : homeLabel, channelId: null }
  })
}

/** The ledger entries an agent answering in the part may be given. */
export async function ledgerForPart(conversationId: string, entries: readonly KeptEntry[], part: PartFilter, deps: LedgerLabelDeps = live): Promise<KeptEntry[]> {
  if (part.all || entries.length === 0) return [...entries]
  const own = (l: LabelledEntry) => part.channelId === null || l.channelId === part.channelId
  return (await labelEntries(conversationId, entries, deps)).filter(l => own(l) && part.sees(l)).map(l => l.entry)
}

/** A stored segment's part and label, as the filter reads it. A segment with no label recorded folds the main conversation. */
export const segmentRecord = (s: Pick<OpenedSegment, 'sourcePlaces' | 'channelId'>) => ({ sourcePlaces: s.sourcePlaces ?? [], channelId: s.channelId ?? null })

/**
 * The segments an agent answering in the part may be given, oldest first, each with its stored ledger head cut to the
 * part. Unfiltered (`part.all`), they are the stored segments as they are.
 *
 * Each part is given only its own (the unit's collaboration spec, section 6): the main conversation's turns the main
 * conversation's segments, a channel's turns that channel's. A summary of the main conversation folds the words of
 * members who cannot access the channel's place, and nobody outside a place speaks into it (security rule 17), in a
 * summary no more than in a message; a channel's summary folds what only its readers may read. Of its own, a part is
 * given only a segment every one of its readers can access all the places of, now: someone who joins a channel is
 * not given a segment folded from records they cannot read.
 */
export async function segmentsForPart(conversation: { id: string }, stored: readonly OpenedSegment[], part: PartFilter, deps: LedgerLabelDeps = live): Promise<OpenedSegment[]> {
  if (part.all) return [...stored]
  const seen = stored.filter(s => { const r = segmentRecord(s); return r.channelId === part.channelId && part.sees(r) })
  return Promise.all(seen.map(async s => ({ ...s, ledgerHead: await ledgerForPart(conversation.id, s.ledgerHead, part, deps) })))
}

/**
 * A channel's own messages its turn reads verbatim: those after the channel's latest fold, whether or not the part may
 * be given that fold's segment (what was folded is never read again as words, as in the main conversation). Pure.
 */
export function channelWindow<T extends { seq: number }>(own: readonly T[], stored: readonly Pick<OpenedSegment, 'lastSeq' | 'channelId'>[], channelId: string): T[] {
  const after = stored.reduce((last, s) => ((s.channelId ?? null) === channelId ? Math.max(last, s.lastSeq) : last), 0)
  return own.filter(m => m.seq > after)
}
