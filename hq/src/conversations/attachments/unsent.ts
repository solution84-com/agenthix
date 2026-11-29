/**
 * Unsent uploads (attachments spec section 4): an attachment whose message was never sent is removed after a day by
 * hq's daily job, record first; its folder then has no record, and the same sweep removes it (storage sweep.ts).
 */
import { prisma } from 'wasp/server'

export const UNSENT_KEPT_MS = 24 * 60 * 60 * 1000

/** Removes the records of attachments added more than a day before `now` that no message carries; how many. */
export async function clearUnsentAttachments(now: Date = new Date()): Promise<number> {
  const { count } = await prisma.conversationAttachment.deleteMany({
    where: { messageId: null, addedAt: { lt: new Date(now.getTime() - UNSENT_KEPT_MS) } },
  })
  return count
}

/** Which of a conversation's attachment ids have a record. */
export async function attachmentsRecorded(conversationId: string, ids: string[]): Promise<Set<string>> {
  const rows = await prisma.conversationAttachment.findMany({ where: { conversationId, id: { in: ids } }, select: { id: true } })
  return new Set(rows.map(r => r.id))
}
