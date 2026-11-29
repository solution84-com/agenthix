/**
 * Opening a compaction's marker, and *Summarise now* (long conversations spec). Summarise now compacts at once, in
 * the same way as at the marks, while it holds the conversation's one-turn lock: never while a reply is being
 * written, and no reply starts until it is done. Messages sent meanwhile wait, and are answered after it. The
 * request returns once the compaction has started; the screens hear the rest over the socket.
 *
 * Each part is summarised on its own: *Summarise now* for a channel folds only that channel, and only someone who
 * reads it may ask (a channel they cannot read is not found, as one that does not exist); its progress is told only to
 * the channel's readers.
 */
import { randomUUID } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import { maySeeRecord } from '../members/reading'
import { partFilterOf } from '../members/parts'
import type { ConversationSegmentView, GetConversationSegmentArgs, SummariseNowArgs } from '../../shared/conversations/protocol'
import type { ResolveConversationAccess } from '../contract'
import { requireConversationReader, requireConversationSpeaker } from '../readingRule'
import { resolveTalkingFor } from '../access/talkingModel'
import { picksArePersonal } from '../answering/personPick'
import { claimLock, releaseLock, renewLock, TURN_RENEW_MS } from '../coordinator/lock'
import { scheduleConversation } from '../coordinator/scheduler'
import { conversationEvents, type ConversationEvents } from '../coordinator/events'
import { Logger } from '../../server/utils/logger'
import { compactor as defaultCompactor } from '.'
import type { SegmentCompactor } from './compactor'
import { openSegment } from './segments'

type Ctx = { user?: { id: string } }

const logger = new Logger('ConversationCompaction')

export const SEGMENT_NOT_FOUND = 'Summary not found'
export const REPLY_RUNNING = 'A reply is being written. Summarise once it has finished.'
export const NOTHING_YET = 'There is not enough in this conversation yet to summarise.'
export const COULD_NOT_SUMMARISE = 'The conversation could not be summarised just now. Try again in a moment.'
export const CHANNEL_NOT_FOUND = 'Not found'

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401)
  return context.user.id
}

export const getConversationSegment = async (args: GetConversationSegmentArgs, context: Ctx): Promise<ConversationSegmentView> => {
  const userId = userOf(context)
  await requireConversationReader(args?.conversationId, userId)
  const found = typeof args.segmentId === 'string'
    ? await prisma.conversationSegment.findFirst({ where: { id: args.segmentId, conversationId: args.conversationId } })
    : null
  // A summary folds what its messages said: one sourced from a place this person cannot access is not theirs to read.
  const row = found && (await maySeeRecord(args.conversationId, found, userId)) ? found : null
  if (!row) throw new HttpError(404, SEGMENT_NOT_FOUND)
  // The label is hq's own: a person is given the summary, never where its record says it came from.
  const { ledgerHead: _head, sourcePlaces: _places, channelId: _channel, ...view } = openSegment(row)
  // A span is named by its times: the difference of its numbers would count what it folds that this person may not
  // see (store/timeline.ts).
  return { ...view, firstSeq: row.firstAt.getTime(), lastSeq: row.lastAt.getTime() }
}

export interface SummariseNowDeps {
  compactor: SegmentCompactor
  resolveAccess: ResolveConversationAccess
  schedule(conversationId: string): void
  events: Pick<ConversationEvents, 'summarise'>
}

const defaults: SummariseNowDeps = {
  compactor: defaultCompactor, resolveAccess: (ref, userId) => resolveTalkingFor(ref, userId, 'summary'), schedule: scheduleConversation, events: conversationEvents,
}

/**
 * Starts the compaction and returns once there is something to fold, before the summariser is asked (walkthrough
 * finding 36: one request waiting on the model ran past the browser's limit). The rest runs apart: its
 * SUMMARISED message and an `ended` event reach the screens over the socket, or a `failed` event with why.
 * `finished` settles when it is done, for the caller that waits (a test).
 */
export async function summariseNow(conversationId: string, userId: string, deps: SummariseNowDeps = defaults, channelId: string | null = null): Promise<{ finished: Promise<void> }> {
  const ref = await requireConversationSpeaker(conversationId, userId)
  // A channel is summarised only for someone who reads it now; one of another conversation, or gone, is read by nobody.
  if (channelId !== null && !(await partFilterOf(conversationId, channelId)).readers.includes(userId)) {
    throw new HttpError(404, CHANNEL_NOT_FOUND)
  }
  const row = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { talkingModel: true, talkingProviderId: true },
  })
  // Nothing fixes a shared conversation's model (answering/personPick.ts): there, a reply written is what says it has begun.
  const begun = (await picksArePersonal(ref))
    ? (await prisma.inferenceTurn.findFirst({ where: { conversationId, state: 'COMPLETED' }, select: { id: true } })) !== null
    : !!row.talkingModel && !!row.talkingProviderId
  if (!begun) throw new HttpError(409, NOTHING_YET)
  const { access, problem } = await deps.resolveAccess(ref, userId)
  if (!access) throw new HttpError(409, problem ?? 'There is no model to summarise with here.')

  // The lock's holder is this compaction, not a turn: recovery finds no turn for it and only lets the lock go.
  const holder = randomUUID()
  if (!(await claimLock(prisma, conversationId, holder, new Date()))) throw new HttpError(409, REPLY_RUNNING)
  const renew = setInterval(() => {
    void renewLock(conversationId, holder).catch(err => logger.warn(`Could not renew the lease of a compaction: ${String(err)}`))
  }, TURN_RENEW_MS)
  renew.unref()

  let folding = false
  let returned!: (folds: boolean) => void
  const started = new Promise<boolean>(resolve => { returned = resolve })
  const tell = (state: 'started' | 'ended' | 'failed', reason?: string) => {
    try {
      const event = { conversationId, state, ...(reason ? { reason } : {}) }
      if (channelId === null) deps.events.summarise?.(event)
      else deps.events.summarise?.(event, channelId)
    } catch (err) {
      logger.warn(`Could not tell the screens about a compaction: ${String(err)}`)
    }
  }
  let failure: unknown = null
  const finished = (async () => {
    try {
      await deps.compactor.compact(conversationId, access, 'person', {
        onFold: () => { folding = true; tell('started'); returned(true) },
        ...(channelId !== null && { channelId }),
      })
      // Nothing written after it folded: another compaction got there first, and its marker stands.
      if (folding) tell('ended')
    } catch (err) {
      logger.error(`Could not summarise conversation ${conversationId}`, err)
      failure = err
      if (folding) tell('failed', COULD_NOT_SUMMARISE)
    } finally {
      clearInterval(renew)
      await releaseLock(prisma, conversationId, holder).catch(err => logger.warn(`Could not let a compaction's lock go: ${String(err)}`))
      deps.schedule(conversationId)
      returned(false)
    }
  })()

  if (await started) return { finished }
  await finished
  if (failure) throw new HttpError(502, COULD_NOT_SUMMARISE)
  throw new HttpError(409, NOTHING_YET)
}

export const summariseConversationNow = async (args: SummariseNowArgs, context: Ctx): Promise<void> => {
  const userId = userOf(context)
  const channelId = typeof args?.channelId === 'string' ? args.channelId : null
  await summariseNow(args?.conversationId, userId, defaults, channelId)
}
