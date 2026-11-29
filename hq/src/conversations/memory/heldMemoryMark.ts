/**
 * The mark on a worker session that it was given its person's memory (heldMemory.ts says what follows from it): set
 * when hq sends its run memory or a `recall` from it finds some, read only here.
 */
import { prisma } from 'wasp/server'
import type { AgentSession } from '@prisma/client'
import { Logger } from '../../server/utils/logger'
import { sessionMayUseMemory, type WorkerSessionFacts } from './memoryRule'
import { boundaryPlace, personPlace } from '../sourcePlaces'
import { mergeSessionMetadata } from '../../sessions/sessionMetadata'

const logger = new Logger('HeldMemory')

export const MARK = 'heldMemory'

/** Whether a session's metadata says it was given its person's memory. */
export function heldMemory(metadata: unknown): boolean {
  return !!metadata && typeof metadata === 'object' && (metadata as Record<string, unknown>)[MARK] === true
}

/** Marks the session as holding its person's memory. Never throws. */
export async function noteHeldMemory(sessionId: string): Promise<void> {
  try {
    await mergeSessionMetadata(sessionId, { [MARK]: true })
  } catch (err) {
    logger.warn(`could not mark session ${sessionId} as holding memory: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/**
 * Whether the session served work its person asked for in their own Private channel while it works in another place:
 * that brief may carry what was recalled there, and the session is the place's worker for their other parts too.
 * Only a session from before a worker served one part asks it (`workerChannelId` null, or not read): a channel's own
 * worker serves that channel alone (work/workers/standingWorker.ts), and only its readers read what it serves.
 */
export async function servedPrivately(session: { id?: string; userId: string; workerChannelId?: string | null } & WorkerSessionFacts): Promise<boolean> {
  if (!session.id || !session.conversationId) return false
  if (session.workerChannelId) return false
  const place = boundaryPlace(session.primaryOwnerType, session.primaryOwnerId)
  const own = personPlace(session.userId)
  if (place === own) return false
  // Only work a run of it took: a brief just moved to it, not yet run, is what it is about to serve, not what it holds.
  const op = await prisma.operation.findFirst({ where: { workerSessionId: session.id, runId: { not: null }, channel: { place: own } }, select: { id: true } })
  return op !== null
}

/** Whether this session holds memory its person may no longer have here: it must not take another brief. */
export async function memoryWithdrawn(session: Pick<AgentSession, 'metadata' | 'userId'> & { id?: string; workerChannelId?: string | null } & WorkerSessionFacts): Promise<boolean> {
  if (await sessionMayUseMemory(session, session.userId)) return false
  return heldMemory(session.metadata) || servedPrivately(session)
}

/** Turns of this process given a person's memory (the probe ran for a person, or a memory tool answered for one). */
const memoryTurns = new Set<string>()
const MEMORY_TURNS_KEPT = 10_000

/** Notes that this turn was built or answered with its person's memory. */
export function noteMemoryTurn(turnId: string): void {
  memoryTurns.delete(turnId)
  memoryTurns.add(turnId)
  // The oldest go first: a turn runs for minutes, so only the newest matter.
  while (memoryTurns.size > MEMORY_TURNS_KEPT) memoryTurns.delete(memoryTurns.values().next().value!)
}

/** Whether this turn was given its person's memory: noted here, or recorded as shown or recalled in the store. */
export async function turnHeldMemory(turnId: string): Promise<boolean> {
  if (memoryTurns.has(turnId)) return true
  return (await prisma.memoryOutcome.findFirst({ where: { turnId }, select: { id: true } })) !== null
}
