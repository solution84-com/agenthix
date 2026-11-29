/**
 * Where a new comment's target is (the unit's comments spec, section 3, and the record file's `sourcePlace`,
 * `conversation` and `channel`): a place's file is its place's; an artefact's or attachment's comment takes that
 * record's conversation, the part it is in, and its own source place. Read from hq's records, never from the client.
 */
import { prisma } from 'wasp/server'
import { isArtefactTarget, isPlaceTarget, placeOfLocation, type CommentTarget } from '@agenthix/core'

export type TargetWhere = {
  file: CommentTarget
  conversationId: string | null
  channelId: string | null
  sourcePlace: string | null
  /** Every source place of what it is on (an artefact can carry several); `sourcePlace` is the first. */
  sourcePlaces: string[]
  artefactId: string | null
  attachmentId: string | null
}

/** The target's facts, or null when its record does not exist. */
export async function whereOf(file: CommentTarget): Promise<TargetWhere | null> {
  if (isPlaceTarget(file)) {
    const place = placeOfLocation(file.loc)
    return { file, conversationId: null, channelId: null, sourcePlace: place, sourcePlaces: [place], artefactId: null, attachmentId: null }
  }
  if (isArtefactTarget(file)) {
    const row = await prisma.conversationArtefact.findUnique({ where: { id: file.artefact }, select: { conversationId: true, channelId: true, sourcePlaces: true } })
    if (!row) return null
    const places = [...new Set(row.sourcePlaces)].sort()
    return { file, conversationId: row.conversationId, channelId: row.channelId, sourcePlace: places[0] ?? null, sourcePlaces: places, artefactId: file.artefact, attachmentId: null }
  }
  const row = await prisma.conversationAttachment.findUnique({ where: { id: file.attachment }, select: { conversationId: true, sourcePlace: true } })
  if (!row) return null
  // An attachment's source place is also its channel: the main conversation's has none.
  const channel = row.sourcePlace
    ? await prisma.conversationChannel.findUnique({ where: { conversationId_place: { conversationId: row.conversationId, place: row.sourcePlace } }, select: { id: true } })
    : null
  if (row.sourcePlace && !channel) return null
  return {
    file, conversationId: row.conversationId, channelId: channel?.id ?? null, sourcePlace: row.sourcePlace,
    sourcePlaces: row.sourcePlace ? [row.sourcePlace] : [], artefactId: null, attachmentId: file.attachment,
  }
}
