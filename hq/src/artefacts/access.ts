/**
 * Who may see and act on an artefact (artefacts spec security rules 1 and 10): access follows its record, never where
 * its files are kept. A person sees it only if they can read its conversation (the reading rule), and, for an artefact
 * of a place's channel, can access that place now. Deleting and restoring it also needs them to be able to post there
 * (a member, not a viewer). Anyone else is told it does not exist.
 */
import { HttpError, prisma } from 'wasp/server'
import { readConversationAs } from '../conversations/readingRule'
import { canAccessPlace } from '../conversations/members/placeAccess'
import { maySeeRecord } from '../conversations/members/reading'
import { findArtefact, type ArtefactRow } from './rows'

export const ARTEFACT_NOT_FOUND = 'Artefact not found'

export { canAccessPlace }

/** The place a channel is for, or null for the main conversation. */
async function channelPlace(channelId: string | null): Promise<string | null> {
  if (!channelId) return null
  const channel = await prisma.conversationChannel.findUnique({ where: { id: channelId }, select: { place: true } })
  return channel?.place ?? 'unknown:'
}

export type ArtefactAccess = { row: ArtefactRow; mayPost: boolean }

/** The artefact as this person may see it, or 404 when they may not see it at all. */
export async function artefactFor(artefactId: unknown, userId: string): Promise<ArtefactAccess> {
  const row = await findArtefact(artefactId)
  if (!row) throw new HttpError(404, ARTEFACT_NOT_FOUND)
  const seen = await seesArtefact(row, userId)
  if (!seen) throw new HttpError(404, ARTEFACT_NOT_FOUND)
  return { row, mayPost: seen.mayPost }
}

/** Whether the person sees this artefact: its part of the conversation, and every one of its source places (the one rule). */
export async function seesArtefact(row: Pick<ArtefactRow, 'conversationId' | 'channelId' | 'sourcePlaces'>, userId: string): Promise<{ mayPost: boolean } | null> {
  const seen = await seesPart(row, userId)
  if (!seen) return null
  return (await maySeeRecord(row.conversationId, row, userId)) ? seen : null
}

/** Whether the person can read the conversation and the artefact's part of it; null when not. */
export async function seesPart(row: Pick<ArtefactRow, 'conversationId' | 'channelId'>, userId: string): Promise<{ mayPost: boolean } | null> {
  let speakingRefusal: string | null
  try {
    ;({ speakingRefusal } = await readConversationAs(row.conversationId, userId))
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 404) return null
    throw err
  }
  const place = await channelPlace(row.channelId)
  if (place && !(await canAccessPlace(place, userId))) return null
  return { mayPost: speakingRefusal === null }
}

/** For deleting and restoring: a member of the conversation who may post in it. */
export async function artefactToChange(artefactId: unknown, userId: string): Promise<ArtefactRow> {
  const { row, mayPost } = await artefactFor(artefactId, userId)
  if (!mayPost) throw new HttpError(403, "Deleting or restoring an artefact needs you to be able to post in its conversation. Nothing was changed.")
  return row
}
