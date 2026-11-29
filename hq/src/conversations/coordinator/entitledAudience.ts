/**
 * What the socket room's emitter decides from, against hq's records (entitledEmit.ts): the record an event is about,
 * and the one rule's answers for a person. Loaded by the emitter only when an event has to be decided.
 */
import { prisma } from 'wasp/server'
import { maySeeRecord, viewerFilter, type ReadRecord } from '../members/reading'
import type { AudienceDeps, EmitLabel } from './entitledEmit'
import { partFilter } from '../members/parts'
import { partReaderDeps } from '../../comments/readers'
import { partOfTurn } from '../store/routing'
import { shownAs } from '../store/timelineEvents'

async function recordOf(conversationId: string, label: Exclude<EmitLabel, 'open' | { turn: string }>): Promise<ReadRecord | null> {
  const select = { conversationId: true, sourcePlaces: true, channelId: true } as const
  if ('channel' in label) {
    // An event about a part as a whole: whoever reads that channel, as its own records are read.
    const row = await prisma.conversationChannel.findUnique({ where: { id: label.channel }, select: { id: true, conversationId: true } })
    return row && row.conversationId === conversationId ? { sourcePlaces: [], channelId: row.id } : null
  }
  if ('message' in label) {
    const row = await prisma.conversationMessage.findUnique({ where: { id: label.message }, select })
    return row && row.conversationId === conversationId ? row : null
  }
  if ('operation' in label) {
    const row = await prisma.operation.findUnique({ where: { id: label.operation }, select })
    return row && row.conversationId === conversationId ? row : null
  }
  if ('artefact' in label) {
    const row = await prisma.conversationArtefact.findUnique({ where: { id: label.artefact }, select })
    return row && row.conversationId === conversationId ? row : null
  }
  const row = await prisma.comment.findUnique({ where: { id: label.comment }, select: { conversationId: true, sourcePlace: true, channelId: true } })
  // A comment on a place's file, told to a conversation it was sent to: its place is what a reader must access.
  return row ? { sourcePlace: row.sourcePlace, channelId: row.conversationId === conversationId ? row.channelId : null } : null
}

const seesAll = async (conversationId: string, userId: string) => (await viewerFilter(conversationId, userId)).hiddenPlaces.length === 0

/**
 * Who a turn streams to, decided when it starts: the readers of the part it answers in (members/parts.ts), from the
 * messages it took. A task's thread cuts no part: it streams to its task's project's readers (comments/readers.ts)
 * from whom it hides nothing, so its starter and a member who opens it mid-turn are streamed to, and nobody else.
 */
async function startingAudience(conversationId: string, turnId: string): Promise<ReadonlySet<string> | null> {
  const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { id: true, home: true } })
  if (!row) return new Set()
  const part = await partFilter(row, await partOfTurn(prisma, conversationId, turnId))
  if (!part.all) return new Set(part.readers)
  const audience = new Set<string>()
  for (const userId of await partReaderDeps.readers(conversationId, null)) if (await seesAll(conversationId, userId)) audience.add(userId)
  return audience
}

export const audienceDeps: AudienceDeps = {
  startingAudience,
  shownAs,
  record: recordOf,
  maySee: maySeeRecord,
  seesAll,
}

