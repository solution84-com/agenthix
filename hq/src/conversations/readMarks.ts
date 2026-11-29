/**
 * Read marks and recency for one person's timeline (the unit's collaboration spec,
 * section 5; safeguards, section 5): each part is numbered on its own, so how far someone has read, and when a
 * conversation last moved for them, are times over what they may read, never a number of one part compared with
 * another's. A mark set before marks were times (`lastReadSeq` alone) still counts, as the main conversation's
 * message it had read through.
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { visibleSql } from './members/reading'

/**
 * The time a reader has read through, as SQL over a message aliased `m` and its reader's row aliased `r` (left
 * joined, so either may be null): their mark, or for a mark set before marks were times, the time of the main
 * conversation's message they had read through; nothing read at all is the start of time.
 */
export const READ_THROUGH_SQL = Prisma.sql`COALESCE(r."lastReadAt", (
  SELECT mm."createdAt" FROM "ConversationMessage" mm
  WHERE mm."conversationId" = m."conversationId" AND mm."channelId" IS NULL AND mm.seq <= r."lastReadSeq"
  ORDER BY mm.seq DESC LIMIT 1
), '-infinity'::timestamp)`

/** The same for one conversation, for a count in Prisma. */
export async function readThroughAt(conversationId: string, reader: { lastReadAt: Date | null; lastReadSeq: number } | undefined): Promise<Date> {
  if (reader?.lastReadAt) return reader.lastReadAt
  if (!reader || reader.lastReadSeq <= 0) return new Date(0)
  const row = await prisma.conversationMessage.findFirst({
    where: { conversationId, channelId: null, seq: { lte: reader.lastReadSeq } }, orderBy: { seq: 'desc' }, select: { createdAt: true },
  })
  return row?.createdAt ?? new Date(0)
}

/**
 * The newest record each of these conversations holds that this person may read now, by conversation. A conversation
 * with none is left out: its place in their list is its creation, not a time of something hidden from them.
 */
export async function newestShownAt(ids: readonly string[], userId: string): Promise<Map<string, Date>> {
  if (ids.length === 0) return new Map()
  const visible = await visibleSql('m', userId)
  const rows = await prisma.$queryRaw<{ conversationId: string; at: Date }[]>`
    SELECT m."conversationId", MAX(m."createdAt") AS at
    FROM "ConversationMessage" m
    WHERE m."conversationId" IN (${Prisma.join([...ids])}) AND m.withdrawn = false
      ${visible}
    GROUP BY m."conversationId"`
  return new Map(rows.map(r => [r.conversationId, r.at]))
}

/**
 * This person has read the conversation through `at`: never backwards, never past now. The main conversation's
 * number is moved with it, to its newest message written by then.
 */
export async function markReadThroughTime(conversationId: string, userId: string, at: Date): Promise<void> {
  const now = new Date()
  const through = at.getTime() > now.getTime() ? now : at
  const reader = await prisma.conversationReader.findUnique({
    where: { conversationId_userId: { conversationId, userId } }, select: { lastReadAt: true, lastReadSeq: true },
  })
  if (reader && through.getTime() <= (await readThroughAt(conversationId, reader)).getTime()) return
  const main = await prisma.conversationMessage.findFirst({
    where: { conversationId, channelId: null, createdAt: { lte: through } }, orderBy: { seq: 'desc' }, select: { seq: true },
  })
  const seq = main?.seq ?? 0
  await prisma.conversationReader.upsert({
    where: { conversationId_userId: { conversationId, userId } },
    create: { conversationId, userId, lastReadSeq: seq, lastReadAt: through },
    update: {},
  })
  await prisma.conversationReader.updateMany({
    where: { conversationId, userId, OR: [{ lastReadAt: null }, { lastReadAt: { lt: through } }] },
    data: { lastReadAt: through },
  })
  await prisma.conversationReader.updateMany({ where: { conversationId, userId, lastReadSeq: { lt: seq } }, data: { lastReadSeq: seq } })
}
