/**
 * Stopping a person's work in a conversation once they may no longer have it (collaboration, section 8; safeguards,
 * section 6; adr-0209):
 *
 * - **Leaving or being removed** stops that person's work in the conversation: their queued and running workers'
 *   briefs, their pending approvals and the lead's calls made for them, each through Stop's own path
 *   (`toolCalls/stop.ts`), so each ends with its cancelled card as a person's Stop does. The next step they authorised
 *   on any outstanding work there is cleared first, so none survives the stop.
 * - **Losing access to a place**, the home included, stops their work there: an operation whose place they can no
 *   longer access. They stay a member.
 *
 * Nothing is deleted: no worker session, transcript or record. A task's conversation is its project's and is left
 * as it is. What is to stop is derived from the facts as they are now, never stored, so the same sweep is the retry:
 * a stop a site could not take is asked again at the next sweep (every room sweep, `server/roomAccess.ts`) and when
 * the site connects (`reconcile/index.ts`), until the site's own frame ends the operation. A check that could not
 * answer stops nothing. Never throws.
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { OUTSTANDING_OPERATION_STATES } from '../../shared/conversations/work'
import { boundaryPlace } from '../sourcePlaces'
import { canAccessPlace } from '../members/placeAccess'
import { Logger } from '../../server/utils/logger'
import { stopOperation } from './toolCalls/stop'

const logger = new Logger('ConversationWorkStopping')

/** An outstanding operation, as the decision needs it. */
export interface OutstandingWork {
  id: string
  conversationId: string
  state: string
  authorisedById: string
  boundaryType: string | null
  boundaryId: string | null
  /** The conversation's home kind: a task's conversation is never stopped here. */
  home: 'PERSON' | 'PROJECT' | 'TASK'
}

export type StopReason = 'not-a-member' | 'lost-access'

/**
 * Why this work must stop, or null to leave it. `member`: whether its person is in the conversation (null when the
 * conversation has no member rows of its own, or the check could not answer). `access`: whether they can access the
 * place it works in (null for work in no place, or when the check could not answer). Only a definite no stops.
 */
export function stopReason(op: OutstandingWork, member: boolean | null, access: boolean | null): StopReason | null {
  if (op.home === 'TASK') return null
  if (member === false) return 'not-a-member'
  if (access === false) return 'lost-access'
  return null
}

/** The order work is stopped in: what has not started first, so a worker's queue never moves on to a brief about to stop. */
const STOP_ORDER: Record<string, number> = { QUEUED: 0, ACCEPTED: 1, WAITING_FOR_APPROVAL: 2, UNCERTAIN: 3, RUNNING: 4 }
export function inStopOrder<T extends { state: string }>(ops: readonly T[]): T[] {
  return [...ops].sort((a, b) => (STOP_ORDER[a.state] ?? 5) - (STOP_ORDER[b.state] ?? 5))
}

export interface StoppingDeps {
  outstanding(scope: StopScope): Promise<OutstandingWork[]>
  /** For each conversation that has member rows of its own, its people; a conversation with none is absent. */
  peopleOf(conversationIds: readonly string[]): Promise<Map<string, Set<string>>>
  canAccess(place: string, personId: string): Promise<boolean>
  /** Stop's own path; the stop is recorded under `byUserId`. */
  stop(conversationId: string, operationId: string, byUserId: string): Promise<unknown>
  /** Clears the next step a person authorised on outstanding work in a conversation. */
  clearContinuations(conversationId: string, personId: string): Promise<number>
}

/** Which outstanding work to look at: by whose it is, the conversation it is in, or the site it runs on. */
export interface StopScope { personIds?: readonly string[]; conversationId?: string; siteId?: string }

export type StopSummary = { stopped: string[]; failed: string[] }

async function answer<T>(ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask()
  } catch (err) {
    logger.warn(`an entitlement check could not answer: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}

async function stopEach(ops: readonly OutstandingWork[], byUserId: (op: OutstandingWork) => string, reason: (op: OutstandingWork) => string, deps: StoppingDeps): Promise<StopSummary> {
  const summary: StopSummary = { stopped: [], failed: [] }
  for (const op of inStopOrder(ops)) {
    try {
      await deps.stop(op.conversationId, op.id, byUserId(op))
      summary.stopped.push(op.id)
      logger.info(`stopped operation ${op.id} in conversation ${op.conversationId} for ${op.authorisedById}: ${reason(op)}`)
    } catch (err) {
      // Left outstanding: the next sweep, or the site's next connect, asks again.
      summary.failed.push(op.id)
      logger.warn(`could not stop operation ${op.id} in conversation ${op.conversationId} (${reason(op)}); it is asked again: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return summary
}

const NOTHING: StopSummary = { stopped: [], failed: [] }

/**
 * A person has left the conversation or been removed from it: everything outstanding they authorised there stops,
 * and the next step of anything of theirs still outstanding is cleared. `byUserId` is who the stop is recorded under:
 * the person leaving, or the admin who removed them.
 */
export async function stopDepartedWork(conversationId: string, personId: string, byUserId: string, deps: StoppingDeps = liveDeps): Promise<StopSummary> {
  try {
    const ops = (await deps.outstanding({ conversationId, personIds: [personId] })).filter(op => op.home !== 'TASK')
    // Their next steps go first: work that ends as it is stopped is no longer outstanding, so would keep its own.
    await deps.clearContinuations(conversationId, personId)
    return await stopEach(ops, () => byUserId, () => 'they are no longer in the conversation', deps)
  } catch (err) {
    logger.error(`could not stop the work of ${personId} in conversation ${conversationId}; the next sweep asks again`, err)
    return NOTHING
  }
}

/**
 * Every outstanding operation in scope whose person is no longer in its conversation, or can no longer access the
 * place it works in, is stopped, recorded under that person. Called after each change that may end access, on every
 * room sweep and when a site connects; a stop already asked is asked again until the site's frame ends it.
 */
export async function stopWorkNoLongerEntitled(scope: StopScope = {}, deps: StoppingDeps = liveDeps): Promise<StopSummary> {
  try {
    const ops = (await deps.outstanding(scope)).filter(op => op.home !== 'TASK')
    if (ops.length === 0) return NOTHING
    const people = await answer(() => deps.peopleOf([...new Set(ops.map(op => op.conversationId))]))
    const access = new Map<string, boolean | null>()
    const toStop: Array<OutstandingWork & { reason: StopReason }> = []
    for (const op of ops) {
      const inIt = people === null ? null : people.has(op.conversationId) ? people.get(op.conversationId)!.has(op.authorisedById) : null
      const place = boundaryPlace(op.boundaryType, op.boundaryId)
      let can: boolean | null = null
      if (place && inIt !== false) {
        const key = `${op.authorisedById} ${place}`
        if (!access.has(key)) access.set(key, await answer(() => deps.canAccess(place, op.authorisedById)))
        can = access.get(key)!
      }
      const reason = stopReason(op, inIt, can)
      if (reason) toStop.push({ ...op, reason })
    }
    const gone = new Set(toStop.filter(op => op.reason === 'not-a-member').map(op => `${op.conversationId} ${op.authorisedById}`))
    for (const pair of gone) {
      const [conversationId, personId] = pair.split(' ') as [string, string]
      await deps.clearContinuations(conversationId, personId)
    }
    return await stopEach(toStop, op => op.authorisedById, op => (op as typeof toStop[number]).reason, deps)
  } catch (err) {
    logger.error('could not check outstanding work against who may still have it; the next sweep asks again', err)
    return NOTHING
  }
}

export const liveDeps: StoppingDeps = {
  async outstanding({ personIds, conversationId, siteId }) {
    const rows = await prisma.operation.findMany({
      where: {
        state: { in: [...OUTSTANDING_OPERATION_STATES] },
        ...(personIds ? { authorisedById: { in: [...personIds] } } : {}),
        ...(conversationId ? { conversationId } : {}),
        ...(siteId ? { siteId } : {}),
        conversation: { home: { in: ['PERSON', 'PROJECT'] } },
      },
      select: {
        id: true, conversationId: true, state: true, authorisedById: true, boundaryType: true, boundaryId: true,
        conversation: { select: { home: true } },
      },
      orderBy: { createdAt: 'asc' },
    })
    return rows.map(({ conversation, ...op }) => ({ ...op, home: conversation.home }))
  },
  async peopleOf(conversationIds) {
    const rows = await prisma.conversationMember.findMany({
      where: { conversationId: { in: [...conversationIds] } }, select: { conversationId: true, personId: true },
    })
    const people = new Map<string, Set<string>>()
    for (const row of rows) {
      const set = people.get(row.conversationId) ?? new Set<string>()
      if (row.personId) set.add(row.personId)
      people.set(row.conversationId, set)
    }
    return people
  },
  canAccess: canAccessPlace,
  stop: stopOperation,
  async clearContinuations(conversationId, personId) {
    const { count } = await prisma.operation.updateMany({
      where: {
        conversationId, state: { in: [...OUTSTANDING_OPERATION_STATES] },
        continuation: { path: ['authorisedById'], equals: personId },
      },
      data: { continuation: Prisma.DbNull },
    })
    return count
  },
}
