/**
 * What one fold writes, and what each of its summariser calls is given (adr-0206; the unit's collaboration spec,
 * section 6: summaries are kept per source place and per part). A fold is of one part, the main conversation or one
 * channel, and reads only that part's messages, segments and ledger entries; within it, one segment per set of source
 * places, so no segment mixes what different readers may see.
 */
import { prisma } from 'wasp/server'
import { unionPlaces, type PlaceValue } from '../sourcePlaces'
import { accessOf, peopleIn } from '../members/reading'
import { everyReaderAccesses } from '../members/rule'
import type { OpenedSegment } from './block'
import type { KeptEntry } from './ledgerHead'
import { labelEntries, segmentRecord } from './partSegments'

/** One set of source places of a fold: the messages that carry exactly it. */
export interface FoldGroup { places: PlaceValue[]; seqs: number[] }

/** Whether everything named by `places` is among `label`: what a reader of a record labelled `label` may also read. */
const within = (places: readonly string[], label: ReadonlySet<string>) => places.every(p => label.has(p))

/**
 * The fold's groups: one per set of places its messages carry, each given every message whose places are among its
 * own (whoever may read its segment can access all of them, so reads each such message too). A narrower group is not
 * written when `everyoneReads` says every reader of the part can access a wider one: nobody would read it. So a
 * one-person conversation, or a person's Private channel, folds into one segment, the person's words with the answers.
 * Pure.
 */
export function foldGroups(rows: ReadonlyArray<{ seq: number; sourcePlaces: readonly string[] }>, everyoneReads?: (places: readonly string[]) => boolean): FoldGroup[] {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq).map(row => ({ seq: row.seq, places: unionPlaces(row.sourcePlaces) }))
  const sets = new Map<string, PlaceValue[]>()
  for (const row of sorted) sets.set(row.places.join(' '), row.places)
  const inside = (inner: readonly string[], outer: readonly string[]) => inner.every(p => outer.includes(p))
  const all = [...sets.values()]
  const wanted = all.filter(places => !all.some(wider => wider.length > places.length && inside(places, wider) && everyoneReads?.(wider)))
  return wanted.map(places => ({ places, seqs: sorted.filter(row => inside(row.places, places)).map(row => row.seq) }))
}

/**
 * The fold's groups, as access stands now. `channelId` null is the main conversation, whose readers are everyone in
 * it; a channel's readers are `readers`, the people who can access its place.
 */
export async function groupsOf(conversationId: string, seqs: readonly number[], channelId: string | null = null, readers?: readonly string[]): Promise<FoldGroup[]> {
  const rows = await prisma.conversationMessage.findMany({ where: { conversationId, channelId, seq: { in: [...seqs] } }, select: { seq: true, sourcePlaces: true } })
  const people = channelId === null ? await peopleIn(conversationId) : [...(readers ?? [])]
  const access = await accessOf(people, new Set(rows.flatMap(r => r.sourcePlaces)))
  return foldGroups(rows, places => people.length > 0 && everyReaderAccesses(places, access))
}

/**
 * What one group's summariser call, and its segment, are given of what came before: only its own part's segments and
 * ledger entries, and of those only what its own readers may read.
 */
export async function pastForGroup(
  conversationId: string, group: FoldGroup, segments: readonly OpenedSegment[], head: readonly KeptEntry[], label = labelEntries,
  channelId: string | null = null,
): Promise<{ segments: OpenedSegment[]; head: KeptEntry[] }> {
  const places = new Set<string>(group.places)
  const entries = async (all: readonly KeptEntry[]) => (await label(conversationId, all)).filter(l => l.channelId === channelId && within(l.sourcePlaces, places)).map(l => l.entry)
  const seen = segments.filter(s => { const r = segmentRecord(s); return r.channelId === channelId && within(r.sourcePlaces, places) })
  return { segments: await Promise.all(seen.map(async s => ({ ...s, ledgerHead: await entries(s.ledgerHead) }))), head: await entries(head) }
}
