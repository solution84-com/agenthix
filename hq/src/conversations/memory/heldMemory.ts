/**
 * A worker that was given its person's memory, once the one memory rule refuses it (the unit's collaboration spec,
 * section 9; safeguards, section 4; security rule 19): when a conversation's people grow from one to more, a worker
 * session keeps what it was given in its harness session and its staged memory file, so
 *
 * - **its next brief runs on a fresh session** (work/workers/standingWorker.ts `gainedReaderSince`, asked where a
 *   standing worker is chosen and where a taken brief is placed: the mark, and the rule's `sessionMayUseMemory`),
 *   whose run is sent no memory, so the site clears the staged file at its start;
 * - **a run of it still going is stopped** (`afterPeopleJoined`), recorded under the person it was for: its staged file
 *   goes when the run ends, and nothing it writes from then on draws on what it was given.
 *
 * So too the lead's side: **a turn running when people join that was built or answered with its person's memory is
 * stopped and writes nothing** (`withheld`: the reply would be shown to the newcomer, which an earlier answer is by
 * design, but this one is not yet written), and **outstanding work such a turn started is stopped**, since its brief
 * carries what the turn recalled.
 *
 * A session is marked when hq sends its run memory, or a `recall` from it finds some (`noteHeldMemory`); the mark is on
 * the session's metadata and never read by anyone but this file. Nothing here throws: the change of membership stands.
 */
import { prisma } from 'wasp/server'
import type { AgentSession } from '@prisma/client'
import { Logger } from '../../server/utils/logger'
import type { WorkerSessionFacts } from './memoryRule'
import { MARK, memoryWithdrawn, turnHeldMemory } from './heldMemoryMark'
import { stopLive } from '../coordinator/liveTurns'
import { OUTSTANDING_OPERATION_STATES } from '../../shared/conversations/work'
import { stopOperation } from '../work/toolCalls/stop'

const logger = new Logger('HeldMemory')

export interface HeldMemoryDeps {
  sessions(conversationId: string): Promise<Array<Pick<AgentSession, 'id' | 'metadata' | 'userId' | 'workerChannelId'> & WorkerSessionFacts>>
  withdrawn(session: Pick<AgentSession, 'metadata' | 'userId' | 'workerChannelId'> & WorkerSessionFacts): Promise<boolean>
  running(sessionId: string): Promise<Array<{ id: string; authorisedById: string }>>
  stop(conversationId: string, operationId: string, byUserId: string): Promise<unknown>
  /** The conversation's running turn, if any. */
  activeTurn(conversationId: string): Promise<string | null>
  turnHeldMemory(turnId: string): Promise<boolean>
  /** Stops the turn running here so that it writes nothing; false when no turn runs here. */
  withholdTurn(conversationId: string): boolean
  /** The conversation's outstanding work, with the turn that started it. */
  outstandingFromTurns(conversationId: string): Promise<Array<{ id: string; turnId: string | null; authorisedById: string }>>
}

export type AfterJoin = { turnWithheld: boolean; stopped: string[] }

async function stopEach(conversationId: string, ops: ReadonlyArray<{ id: string; authorisedById: string }>, stopped: string[], deps: HeldMemoryDeps): Promise<void> {
  for (const op of ops) {
    if (stopped.includes(op.id)) continue
    try {
      await deps.stop(conversationId, op.id, op.authorisedById)
      stopped.push(op.id)
    } catch (err) {
      logger.warn(`could not stop operation ${op.id}, which holds memory someone new may not read: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}

/**
 * After people joined the conversation: the running turn and the work given memory the rule now refuses are stopped.
 * Called only when the conversation's people grew, so a conversation that had one person now has several.
 */
export async function afterPeopleJoined(conversationId: string, deps: HeldMemoryDeps = liveHeldMemoryDeps): Promise<AfterJoin> {
  const stopped: string[] = []
  let turnWithheld = false
  try {
    const turnId = await deps.activeTurn(conversationId)
    if (turnId && (await deps.turnHeldMemory(turnId))) turnWithheld = deps.withholdTurn(conversationId)
  } catch (err) {
    logger.warn(`the running turn of ${conversationId} was not checked for memory: ${err instanceof Error ? err.message : String(err)}`)
  }
  try {
    const fromTurns = await deps.outstandingFromTurns(conversationId)
    const held = new Map<string, boolean>()
    for (const op of fromTurns) {
      if (!op.turnId) continue
      if (!held.has(op.turnId)) held.set(op.turnId, await deps.turnHeldMemory(op.turnId))
    }
    await stopEach(conversationId, fromTurns.filter(op => op.turnId && held.get(op.turnId)), stopped, deps)
  } catch (err) {
    logger.warn(`the work of ${conversationId} started with memory was not checked: ${err instanceof Error ? err.message : String(err)}`)
  }
  try {
    for (const session of await deps.sessions(conversationId)) {
      if (!(await deps.withdrawn(session))) continue
      await stopEach(conversationId, await deps.running(session.id), stopped, deps)
    }
  } catch (err) {
    logger.warn(`the workers of ${conversationId} holding memory were not checked: ${err instanceof Error ? err.message : String(err)}`)
  }
  return { turnWithheld, stopped }
}

export const liveHeldMemoryDeps: HeldMemoryDeps = {
  sessions: conversationId => prisma.agentSession.findMany({
    where: { conversationId, metadata: { path: [MARK], equals: true } },
    select: { id: true, metadata: true, userId: true, conversationId: true, primaryOwnerType: true, primaryOwnerId: true, workerChannelId: true },
  }),
  withdrawn: memoryWithdrawn,
  running: sessionId => prisma.operation.findMany({
    // A brief not yet taken by a run moves to the fresh session instead (work/workers/freshStart.ts).
    where: { workerSessionId: sessionId, OR: [{ state: { in: ['RUNNING', 'UNCERTAIN', 'WAITING_FOR_APPROVAL'] } }, { state: 'ACCEPTED', runId: { not: null } }] },
    select: { id: true, authorisedById: true },
  }),
  stop: stopOperation,
  async activeTurn(conversationId) {
    return (await prisma.conversation.findUnique({ where: { id: conversationId }, select: { activeTurnId: true } }))?.activeTurnId ?? null
  },
  turnHeldMemory,
  withholdTurn: conversationId => stopLive(conversationId, 'withheld'),
  outstandingFromTurns: conversationId => prisma.operation.findMany({
    where: { conversationId, turnId: { not: null }, state: { in: [...OUTSTANDING_OPERATION_STATES] } },
    select: { id: true, turnId: true, authorisedById: true },
  }),
}
