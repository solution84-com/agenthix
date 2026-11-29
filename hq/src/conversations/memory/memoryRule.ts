/**
 * The one memory rule (the unit's collaboration spec, section 9; safeguards, section 4; security rules 8 and 19): may
 * a person's memory be read or written for this turn or worker, here. Every reader and writer of a person's memory in
 * a conversation asks this, and nothing else decides it: the probe before a turn (turnPrincipal.ts), the memory tools
 * of a turn and of a run (memory/principal.ts), and the memory a run starts with (agents/dispatchService.ts).
 *
 * Memory is used only where the person it belongs to is its only reader, now and by construction:
 *
 * - **A conversation with one person in it**, and no other; or
 * - **that person's own Private channel** (the channel of their own space) in a conversation of several, for a turn
 *   answering there. Nobody else can ever read it. A place's channel that one member alone can read today is not such
 *   a part: a project's admins can add a reader tomorrow. A worker gets none in a conversation of several, even one
 *   in the person's own space (rule 8: a worker only where the conversation has one person).
 *
 * In both, **no comment someone else sees has been sent to the conversation**: a reply in a comment's thread on a
 * place's file, or on an artefact or an attachment others read, is shown to them, and a comment sent once stays in
 * the window of every later turn and within reach of `comments_reply`. A comment whose readers cannot be told is taken
 * as one others see.
 *
 * Every fact is read from hq's records (the turn's capability, the worker's session, the channel's row), never from an
 * argument an agent or a client gave. In a task's conversation, only the comment
 * test is added to today's rules, which the callers keep (`personOfTurnHome`, a run's own home).
 */
import { prisma } from 'wasp/server'
import { isPlaceTarget, readCommentTarget } from '@agenthix/core'
import { peopleIn } from '../members/reading'
import { boundaryPlace, personPlace } from '../sourcePlaces'
import { personalOwnerOf } from '../../projects/personalProject'
import { partReaderDeps } from '../../comments/readers'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('MemoryRule')

/** Where memory would be used: a turn of a conversation, in one part, or a worker of a conversation, in one place. */
export type MemoryWhere =
  | { kind: 'turn'; conversationId: string; channelId: string | null; turnId: string | null }
  | { kind: 'worker'; conversationId: string; place: string | null }

/** The facts the rule decides from, as they stand now. */
export type MemoryFacts = {
  /** The conversation exists. */
  found: boolean
  /** Shared conversations are on and this is not a task's conversation: membership decides who reads. */
  cut: boolean
  /** Its people, with `cut`; empty otherwise. */
  people: readonly string[]
  /** The place of the part: a turn's channel's place, a worker's place; null for the main conversation. */
  partPlace: string | null
  /** It is for a worker, not a turn. */
  worker: boolean
  /** Something the turn or worker carries is a comment someone other than the person sees. */
  sharedComment: boolean
}

export type MemoryDecision =
  | { allowed: true }
  | { allowed: false; why: 'no-person' | 'gone' | 'comment' | 'others-read' }

const NO_CHANNEL = 'unknown:'

/** The rule over known facts. Pure. */
export function decideMemory(personId: string | null, facts: MemoryFacts): MemoryDecision {
  if (!personId) return { allowed: false, why: 'no-person' }
  if (!facts.found) return { allowed: false, why: 'gone' }
  if (facts.sharedComment) return { allowed: false, why: 'comment' }
  if (!facts.cut) return { allowed: true }
  if (facts.people.every(p => p === personId)) return { allowed: true }
  if (!facts.worker && facts.people.includes(personId) && facts.partPlace === personPlace(personId)) return { allowed: true }
  return { allowed: false, why: 'others-read' }
}

/** What a comment is on, and for an artefact's or an attachment's, the part of which conversation it shows in. */
export type CommentFacts = { file: unknown; conversationId: string | null; channelId: string | null }

export interface MemoryRuleDeps {
  conversation(id: string): Promise<{ home: string } | null>
  people(conversationId: string): Promise<string[]>
  /** A channel's place, when it is this conversation's. */
  channelPlace(conversationId: string, channelId: string): Promise<string | null>
  /** Every comment sent to the conversation, in any part. */
  comments(where: MemoryWhere): Promise<CommentFacts[]>
  /** The person a project is the own space of, if any. */
  personalOwner(projectId: string): Promise<string | null>
  /** Who reads a part of a conversation (comments/readers.ts). */
  partReaders(conversationId: string, channelId: string | null): Promise<string[]>
}

/** Whether anyone but this person sees the comment. What cannot be told is taken as seen by others. */
export async function othersSeeComment(comment: CommentFacts, personId: string, deps: Pick<MemoryRuleDeps, 'personalOwner' | 'partReaders'>): Promise<boolean> {
  const target = readCommentTarget(comment.file)
  if (!target) return true
  if (isPlaceTarget(target)) {
    const { ownerType, ownerId } = target.loc
    if (ownerType === 'user') return ownerId !== personId
    return (await deps.personalOwner(ownerId)) !== personId
  }
  if (!comment.conversationId) return true
  const readers = await deps.partReaders(comment.conversationId, comment.channelId)
  return readers.length === 0 || readers.some(r => r !== personId)
}

export async function memoryFacts(personId: string, where: MemoryWhere, deps: MemoryRuleDeps): Promise<MemoryFacts> {
  const conversation = await deps.conversation(where.conversationId)
  if (!conversation) return { found: false, cut: false, people: [], partPlace: null, worker: where.kind === 'worker', sharedComment: false }
  const cut = conversation.home !== 'TASK'
  let partPlace: string | null
  if (where.kind === 'worker') partPlace = where.place
  else partPlace = where.channelId === null ? null : (await deps.channelPlace(where.conversationId, where.channelId)) ?? NO_CHANNEL
  let sharedComment = false
  for (const comment of await deps.comments(where)) {
    if (await othersSeeComment(comment, personId, deps)) { sharedComment = true; break }
  }
  return { found: true, cut, people: cut ? await deps.people(where.conversationId) : [], partPlace, worker: where.kind === 'worker', sharedComment }
}

/** The rule, on the facts as they stand now. Never throws: a fact that cannot be read refuses. */
export async function memoryDecision(personId: string | null, where: MemoryWhere, deps: MemoryRuleDeps = liveDeps): Promise<MemoryDecision> {
  if (!personId) return { allowed: false, why: 'no-person' }
  try {
    return decideMemory(personId, await memoryFacts(personId, where, deps))
  } catch (err) {
    logger.warn(`the memory rule could not read its facts for ${where.conversationId}; memory is not used: ${err instanceof Error ? err.message : String(err)}`)
    return { allowed: false, why: 'gone' }
  }
}

export async function mayUseMemory(personId: string | null, where: MemoryWhere, deps: MemoryRuleDeps = liveDeps): Promise<boolean> {
  return (await memoryDecision(personId, where, deps)).allowed
}

export const liveDeps: MemoryRuleDeps = {
  conversation: id => prisma.conversation.findUnique({ where: { id }, select: { home: true } }),
  people: peopleIn,
  async channelPlace(conversationId, channelId) {
    const row = await prisma.conversationChannel.findUnique({ where: { id: channelId }, select: { place: true, conversationId: true } })
    return row && row.conversationId === conversationId ? row.place : null
  },
  async comments(where) {
    const sends = await prisma.commentSend.findMany({ where: { conversationId: where.conversationId }, select: { commentId: true } })
    const ids = [...new Set(sends.map(s => s.commentId))]
    if (ids.length === 0) return []
    const comments = await prisma.comment.findMany({ where: { id: { in: ids } }, select: { file: true, conversationId: true, channelId: true } })
    // A comment sent here and since removed is not known to anyone now: taken as one others see.
    return comments.length === ids.length ? comments : [...comments, { file: null, conversationId: null, channelId: null }]
  },
  personalOwner: personalOwnerOf,
  partReaders: (conversationId, channelId) => partReaderDeps.readers(conversationId, channelId),
}

/** A worker's session, as the rule reads it: the conversation it serves and the place it works in. */
export type WorkerSessionFacts = { conversationId: string | null; primaryOwnerType: string | null; primaryOwnerId: string | null }

/** The rule for a run of this session; a session that serves no conversation is left to the run's own rules. */
export async function sessionMayUseMemory(session: WorkerSessionFacts, personId: string | null, deps: MemoryRuleDeps = liveDeps): Promise<boolean> {
  if (!personId) return false
  if (!session.conversationId) return true
  return mayUseMemory(personId, { kind: 'worker', conversationId: session.conversationId, place: boundaryPlace(session.primaryOwnerType, session.primaryOwnerId) }, deps)
}
