/**
 * Each part of a conversation is measured on its own (the unit's collaboration spec, section 6): the marks of
 * compaction and the room the zoom tools have left read the last turn of the part they are for, never a turn of
 * another part. A turn's part is the part of the messages it took, as `partOfTurn` reads it (store/routing.ts): the
 * first person's message or card it took; a turn that took none answers in the main conversation.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'

/** Turns are read this many at a time, newest first, until one of the part is found: none are skipped. */
const PAGE = 50

/** The newest turn matching `where` that answered in the part `channelId` (null: the main conversation), or null. */
export async function lastTurnOfPart(
  conversationId: string,
  channelId: string | null,
  where: Prisma.InferenceTurnWhereInput,
  orderBy: 'endedAt' | 'createdAt',
): Promise<{ id: string; contextTokens: number } | null> {
  for (let skip = 0; ; skip += PAGE) {
    const turns = await prisma.inferenceTurn.findMany({
      where: { ...where, conversationId }, orderBy: [{ [orderBy]: 'desc' }, { id: 'desc' }], skip, take: PAGE,
      select: { id: true, contextTokens: true },
    })
    if (turns.length === 0) return null
    const parts = await partsOfTurns(conversationId, turns.map(t => t.id))
    const found = turns.find(t => (parts.get(t.id) ?? null) === channelId)
    if (found) return found
    if (turns.length < PAGE) return null
  }
}

/** Each turn's part, from the first message it took; a turn that took none is absent (the main conversation). */
async function partsOfTurns(conversationId: string, turnIds: readonly string[]): Promise<Map<string, string | null>> {
  const taken = await prisma.conversationMessage.findMany({
    where: { conversationId, turnId: { in: [...turnIds] }, role: { in: ['PERSON', 'PLATFORM'] } },
    orderBy: { createdAt: 'asc' },
    select: { turnId: true, channelId: true },
  })
  const parts = new Map<string, string | null>()
  for (const row of taken) if (row.turnId && !parts.has(row.turnId)) parts.set(row.turnId, row.channelId)
  return parts
}
