/**
 * A turn's context's source places (adr-0206; the unit's collaboration safeguards, section 2): the union of the
 * places of every record hq put in it — the window's messages, every segment the compaction block names, and the
 * records the ledger head it shows came from. The reply carries them, with what its tools read (turn.ts), so a
 * plain answer drawn from a place's result is that place's. hq computes it; the agent never states it.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { OpenedSegment } from '../long/block'
import { unionPlaces, type PlaceValue } from '../sourcePlaces'
import type { PartFilter } from '../members/parts'

/** The ledger head's sources: the operations and main-conversation messages its entries name, and the labels they carry. */
export function ledgerSources(segments: readonly OpenedSegment[]): { operationIds: string[]; seqs: number[]; places: string[] } {
  // The block shows the head of every segment of the latest span (long/block.ts).
  const lastSeq = segments.reduce((last, s) => Math.max(last, s.lastSeq), 0)
  const head = segments.filter(s => s.lastSeq === lastSeq).flatMap(s => s.ledgerHead)
  return {
    operationIds: [...new Set(head.flatMap(e => (e.operationId ? [e.operationId] : [])))],
    seqs: [...new Set(head.flatMap(e => (e.sourceSeq !== undefined ? [e.sourceSeq] : [])))],
    places: [...new Set(head.flatMap(e => e.places ?? []))],
  }
}

export async function contextPlaces(
  conversationId: string,
  readIds: readonly string[],
  segments: readonly OpenedSegment[],
): Promise<PlaceValue[]> {
  const { operationIds, seqs, places } = ledgerSources(segments)
  const [messages, folded, operations] = await Promise.all([
    readIds.length > 0 || seqs.length > 0
      ? prisma.conversationMessage.findMany({
        where: { conversationId, OR: [{ id: { in: [...readIds] } }, { channelId: null, seq: { in: seqs } }] },
        select: { sourcePlaces: true },
      })
      : [],
    segments.length > 0
      ? prisma.conversationSegment.findMany({ where: { conversationId, id: { in: segments.map(s => s.id) } }, select: { sourcePlaces: true } })
      : [],
    operationIds.length > 0
      ? prisma.operation.findMany({ where: { conversationId, id: { in: operationIds } }, select: { sourcePlaces: true } })
      : [],
  ])
  return unionPlaces(places, ...[...messages, ...folded, ...operations].map(r => r.sourcePlaces))
}

/**
 * Every place the main conversation's records came from: what a reply carries when hq cannot say which of them it
 * read — the light model's, which reads the voice recap, drawn from the whole conversation. Where the light model is
 * given only what its part may read and no recap (`part`), only the places of those records.
 */
export async function everyPlaceOf(db: Pick<Prisma.TransactionClient, 'conversationMessage'>, conversationId: string, part?: PartFilter): Promise<PlaceValue[]> {
  const rows = await db.conversationMessage.findMany({ where: { conversationId, channelId: null }, select: { sourcePlaces: true, channelId: true, role: true, authorId: true } })
  return unionPlaces(...rows.filter(r => !part || part.sees(r)).map(r => r.sourcePlaces))
}
