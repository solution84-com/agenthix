/**
 * The live answers `access.ts` decides from: the file-open rule for a place's location (`assertLocationAccess`), the
 * artefacts' rule for a conversation's part (`seesPart`: the reading rule, and the channel's place now), and the
 * record a comment is on as its own feature decides who sees it. A site that cannot confirm a workspace is a refusal,
 * never a pass.
 */
import { HttpError, prisma } from 'wasp/server'
import { isArtefactTarget, type CommentTarget, type LocationRef } from '@agenthix/core'
import { assertLocationAccess } from '../storage/locationAccess'
import { canAccessPlace, seesPart } from '../artefacts/access'
import { maySeeRecord } from '../conversations/members/reading'
import { seesAttachment } from '../conversations/attachments/visibility'
import type { CommentAccessDeps } from './access'

async function location(loc: LocationRef, userId: string, use: 'read' | 'work'): Promise<boolean> {
  try {
    await assertLocationAccess({ ...loc, ownerType: loc.ownerType }, userId, use)
    return true
  } catch (err) {
    if (err instanceof HttpError && err.statusCode !== 401) return false
    throw err
  }
}

async function recordSeen(target: CommentTarget, userId: string): Promise<boolean> {
  if (isArtefactTarget(target)) {
    const row = await prisma.conversationArtefact.findUnique({
      where: { id: target.artefact }, select: { contentId: true, removedAt: true, conversationId: true, channelId: true, sourcePlaces: true },
    })
    // A draft has no published files to comment on; one in Recently deleted keeps its comments, as "file missing".
    if (!row || row.contentId === null || row.removedAt !== null) return false
    return maySeeRecord(row.conversationId, row, userId)
  }
  if (!('attachment' in target)) return false
  const row = await prisma.conversationAttachment.findUnique({
    where: { id: target.attachment }, select: { sourcePlace: true, messageId: true, addedById: true, removedAt: true },
  })
  if (!row || row.removedAt) return false
  return seesAttachment(row, userId, { mayReadPlace: canAccessPlace })
}

export const commentAccessDeps: CommentAccessDeps = {
  location,
  part: (conversationId, channelId, userId) => seesPart({ conversationId, channelId }, userId),
  place: canAccessPlace,
  recordSeen,
}
