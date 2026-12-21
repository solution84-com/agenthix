/**
 * `ConversationAttachment` rows (attachments spec section 2): the one module that writes or reads them. A row is
 * written after its file (adding.ts), linked to its message in the step that admits the message (`linkAttachmentsIn`),
 * and goes with its conversation or its message; nothing changes one after that but the retention marks.
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma, type ConversationAttachment } from '@prisma/client'
import { SHARED_FILES_PER_MESSAGE, type AttachmentView, type SharedFile, type SharedFileKind } from '@agenthix/core'
import { mayReadPlace } from '../../workflows/placeAccess'
import { parsePlace } from '../sourcePlaces'
import type { NewAttachment } from './adding'

export function toAttachmentView(row: ConversationAttachment): AttachmentView {
  return {
    id: row.id, conversationId: row.conversationId, name: row.name, kind: row.kind as SharedFileKind, type: row.type,
    size: row.size, addedBy: row.addedById, addedAt: row.addedAt.toISOString(), messageId: row.messageId,
    removed: row.removedAt !== null,
  }
}

/** The earlier shape a client before 1.4 reads a message's files in (core's `SharedFile`). */
export function sharedShapeOf(row: Pick<ConversationAttachment, 'name' | 'kind' | 'type' | 'size'>): SharedFile {
  return { name: row.name, kind: row.kind as SharedFileKind, mime: row.type, size: row.size }
}

/**
 * Writes the record unless the person already has `unsentMax` unsent here; null then. The count and the write hold a
 * lock on the person's uploads in the conversation, so uploads made together can't all pass the count.
 */
export async function recordAttachment(row: NewAttachment, unsentMax: number): Promise<AttachmentView | null> {
  try {
    return await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`unsent-attachments:${row.conversationId}:${row.addedById}`}, 0))`
      const unsent = await tx.conversationAttachment.count({ where: unsentOf(row.conversationId, row.addedById, row.sourcePlace) })
      if (unsent >= unsentMax) return null
      return toAttachmentView(await tx.conversationAttachment.create({ data: row }))
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') throw new HttpError(404, 'Conversation not found')
    throw err
  }
}

const unsentOf = (conversationId: string, userId: string, sourcePlace: string | null): Prisma.ConversationAttachmentWhereInput =>
  ({ conversationId, addedById: userId, messageId: null, sourcePlace })

export function unsentCount(conversationId: string, userId: string, sourcePlace: string | null): Promise<number> {
  return prisma.conversationAttachment.count({ where: unsentOf(conversationId, userId, sourcePlace) })
}

/** A place's channel of this conversation that the person may read; told as not found otherwise. */
export async function requireChannelReader(conversationId: string, place: string, userId: string): Promise<void> {
  const parsed = parsePlace(place)
  const channel = parsed && await prisma.conversationChannel.findFirst({ where: { conversationId, place }, select: { id: true } })
  if (!channel || !(await mayReadPlaceValue(place, userId))) throw new HttpError(404, 'That part of the conversation was not found. Nothing was added.')
}

export async function mayReadPlaceValue(place: string, userId: string): Promise<boolean> {
  const parsed = parsePlace(place)
  // A file is added in a part, and no part is a project's tasks.
  if (!parsed || parsed.kind === 'tasks') return false
  return mayReadPlace({ type: parsed.kind === 'person' ? 'user' : 'project', id: parsed.id }, userId)
}

export const ATTACHMENTS_NOT_ADDED =
  'One of the photos or files is not one you added here, or is already sent. Add it again. Nothing was sent.'

type Link = { conversationId: string; userId: string; sourcePlace: string | null; ids: readonly string[] }

const unsentWhere = (link: Link): Prisma.ConversationAttachmentWhereInput => ({
  id: { in: [...link.ids] }, conversationId: link.conversationId, addedById: link.userId, sourcePlace: link.sourcePlace,
  messageId: null, deletedAt: null, removedAt: null,
})

/**
 * The attachments a message being admitted carries, read in the caller's transaction, in the order given: each must
 * be this conversation's, added by the sender in this part (`sourcePlace`), on no message yet, and live. Any id that
 * is not refuses the message whole.
 */
export async function unsentAttachmentsIn(tx: Prisma.TransactionClient, link: Link): Promise<ConversationAttachment[]> {
  if (link.ids.length === 0) return []
  if (link.ids.length > SHARED_FILES_PER_MESSAGE) throw new HttpError(400, `A message carries at most ${SHARED_FILES_PER_MESSAGE} photos or files`)
  const rows = await tx.conversationAttachment.findMany({ where: unsentWhere(link) })
  const byId = new Map(rows.map(r => [r.id, r]))
  if (byId.size !== link.ids.length) throw new HttpError(400, ATTACHMENTS_NOT_ADDED)
  return link.ids.map(id => byId.get(id) as ConversationAttachment)
}

/** Links them to the admitted message in the same transaction; refused whole if one was taken meanwhile. */
export async function linkAttachmentsIn(tx: Prisma.TransactionClient, link: Link & { messageId: string }): Promise<void> {
  if (link.ids.length === 0) return
  const linked = await tx.conversationAttachment.updateMany({ where: unsentWhere(link), data: { messageId: link.messageId } })
  if (linked.count !== link.ids.length) throw new HttpError(400, ATTACHMENTS_NOT_ADDED)
}

/**
 * The person's unsent attachments that a client before 1.4 names by file name (its `shared`), as ids: each name takes
 * the oldest unsent one of that name not already taken. An entry with an id names it directly. Null when one of them
 * matches nothing, so the message is refused as `ATTACHMENTS_NOT_ADDED`.
 */
export async function idsForShared(
  conversationId: string, userId: string, shared: ReadonlyArray<{ name: string; id?: unknown }>,
): Promise<string[] | null> {
  if (shared.length === 0) return []
  const unsent = await prisma.conversationAttachment.findMany({
    where: { conversationId, addedById: userId, messageId: null, sourcePlace: null, deletedAt: null },
    orderBy: { addedAt: 'asc' }, select: { id: true, name: true },
  })
  const taken = new Set<string>()
  const ids: string[] = []
  for (const s of shared) {
    const match = unsent.find(u => !taken.has(u.id) && (typeof s.id === 'string' ? u.id === s.id : u.name === s.name))
    if (!match) return null
    taken.add(match.id)
    ids.push(match.id)
  }
  return ids
}

/** The conversation's attachments, oldest first, for the reading rule to filter. */
export function attachmentRowsOf(conversationId: string, ids?: readonly string[]): Promise<ConversationAttachment[]> {
  return prisma.conversationAttachment.findMany({
    where: { conversationId, ...(ids && { id: { in: [...ids] } }) },
    orderBy: { addedAt: 'asc' },
  })
}
