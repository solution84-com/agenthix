/**
 * The rule that an agent works on one task at a time in a project, enforced by
 * the database. Before, the check ("is a task of this agent running in
 * this project?") and the write that took the slot were two statements, so two
 * claims racing — two Starts, a Start and a run's end, or two hq processes — could
 * both see the slot free and both start a run.
 *
 * Each claim now runs in one transaction that first takes a Postgres advisory
 * lock keyed on the (agent, project) pair, then checks and writes. Every claim
 * of that pair queues on the same lock, across connections and processes, so
 * exactly one sees the slot free; the lock is released when the transaction
 * ends. The write itself is still conditional on the task's state, so a task a
 * stop or a revoke moved meanwhile is never pulled back to RUN_ACTIVE.
 *
 * Chosen over a partial unique index (one RUN_ACTIVE row per pair): that needs a
 * hand-written migration Prisma cannot express in the schema, and a violated
 * index surfaces as an error to translate rather than an answer. The lock needs
 * no schema change and keeps "slot taken" an ordinary result.
 *
 * Each agent's queued tasks in a project form one line (spec "The words"): the
 * tasks someone started for it — a person's Run or Start, a start time, an
 * agent's tool (`runStartedBy`) — taken one at a time in the project's rank
 * order (agentLineOrder.ts). Nothing else is ever in a line (adr-0175): a
 * queued task with no explicit starter is never claimed.
 *
 * Nor is one whose words someone who can't see the work changed, until a member has read them (access.md A10,
 * projects/taskWords.ts): its turn comes and it is held, waiting for a person, and the line goes on past it. The same
 * goes for one that would run with the access of an owner somebody else chose, until that owner has read it (Home and Questions, O7).
 */
import { withExecutionState } from '../projects/executionState'
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { notifyBoardsOfTasks } from '../projects/boardNotify'
import { startedForAPerson, EXPLICIT_STARTERS, LINE_ORDER, explicitStarterOf, type ExplicitStarter } from './agentLineOrder'
import { HELD_FOR_RECONNECT_REASON, NEW_OWNER_REASON, REWORDED_REASON, WAITING_FOR_AGENT_REASON } from './taskExecutionReasons'
import { notifyTaskWaiting } from './taskWaitingNotification'
import { startBegins } from './startsUnderWay'

type Tx = Prisma.TransactionClient

export { WAITING_FOR_AGENT_REASON }
export const SLOT_TAKEN_REASON = 'execution slot available'

/**
 * In its agent's line: queued by an explicit act, not archived, and not held for a site that is down (the reconnect
 * drain owns those). Its type says nothing of whether it runs (adr-0233).
 */
export const IN_LINE: Prisma.TaskWhereInput = {
  runState: 'RUN_QUEUED',
  runStartedBy: { in: [...EXPLICIT_STARTERS] },
  archived: false,
  OR: [{ runStateReason: null }, { runStateReason: { not: HELD_FOR_RECONNECT_REASON } }],
}

async function lockPair(tx: Tx, agentId: string, projectId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${agentId}), hashtext(${projectId}))`
}

async function slotHeld(tx: Tx, agentId: string, projectId: string, exceptTaskId?: string): Promise<boolean> {
  const running = await tx.task.findFirst({
    where: {
      assignedAgentId: agentId, projectId, runState: 'RUN_ACTIVE',
      ...(exceptTaskId ? { id: { not: exceptTaskId } } : {}),
    },
    select: { id: true },
  })
  return running !== null
}

/**
 * A person's start, or the start time a person set, counts from 0 (adr-0091). An agent's start keeps the depth its
 * tool wrote when it put the task in line (server/controlplane/startGate.ts), so a chain is never reset by its own
 * links.
 */
function depthReset(startedBy: ExplicitStarter): { queueDepth?: number } {
  return startedBy === 'agent' ? {} : { queueDepth: 0 }
}

/** A start held until a member has read what the task says; `runStartedBy` stays, so it goes on as it was started. */
const HELD_UNREAD = withExecutionState({ runState: 'RUN_BLOCKED' as const, runStateReason: REWORDED_REASON })

/** The same, of one that would use the access of an owner who hasn't read it (Home and Questions, O7). */
const HELD_FOR_OWNER = withExecutionState({ runState: 'RUN_BLOCKED' as const, runStateReason: NEW_OWNER_REASON })

/** A start somebody made is theirs, whoever owns the task; any other has the owner's access, once they have read it. */
const OWNER_MAY_BE_USED: Prisma.TaskWhereInput = {
  OR: [{ ownerUnread: false }, { runStartedBy: { in: EXPLICIT_STARTERS.filter(startedForAPerson) }, runOnBehalfOfUserId: { not: null } }],
}

export async function tellNewOwner(taskId: string): Promise<void> {
  await notifyTaskWaiting(taskId, 'You are its owner now, and it would run with your access. Read it, then press Review to let it start.')
}

/** The task's person is told, with nobody named: a stored notification names no one (adr-0100). */
export async function tellHeldUnread(taskId: string): Promise<void> {
  await notifyTaskWaiting(taskId, 'Someone who can’t see this project’s work changed what it says. Read it, then press Review or Run.')
}

export type ClaimResult = 'claimed' | 'waiting' | 'held' | 'heldForOwner' | 'skipped'

/**
 * Starts this task if its agent holds no RUN_ACTIVE task in the project:
 * steps it to RUN_ACTIVE and records what started it. When the slot is held it
 * stays RUN_QUEUED, now asked to start (`runStartedBy`), with a reason that
 * says what it waits for — it goes ahead when the agent's running task ends.
 * 'held' when nobody who works in the project has read what it says now, 'heldForOwner' when its new owner hasn't.
 * 'skipped' when the task is not pending (already started, withdrawn, stopped).
 */
export async function claimTask(
  taskId: string,
  agentId: string,
  projectId: string,
  startedBy: ExplicitStarter,
  personId: string | null = null,
): Promise<ClaimResult> {
  // Whose behalf the run is on goes with what started it (spec §9): a person's, or nobody's.
  const runOnBehalfOfUserId = startedForAPerson(startedBy) ? personId : null
  // Only a task of this pair: a task reassigned or moved meanwhile is another line's.
  const pending: Prisma.TaskWhereInput = { id: taskId, assignedAgentId: agentId, projectId, runState: 'RUN_QUEUED' }
  const read: Prisma.TaskWhereInput = { ...pending, rewordedAt: null, ...(runOnBehalfOfUserId === null ? { ownerUnread: false } : {}) }
  const result = await prisma.$transaction(async (tx) => {
    await lockPair(tx, agentId, projectId)
    const { count: held } = await tx.task.updateMany({
      where: { ...pending, rewordedAt: { not: null } }, data: { ...HELD_UNREAD, runStartedBy: startedBy, runOnBehalfOfUserId, ...depthReset(startedBy) },
    })
    if (held === 1) return 'held'
    if (runOnBehalfOfUserId === null) {
      const { count: unread } = await tx.task.updateMany({
        where: { ...pending, ownerUnread: true }, data: { ...HELD_FOR_OWNER, runStartedBy: startedBy, runOnBehalfOfUserId, ...depthReset(startedBy) },
      })
      if (unread === 1) return 'heldForOwner'
    }
    if (await slotHeld(tx, agentId, projectId, taskId)) {
      const { count } = await tx.task.updateMany({
        where: read,
        data: { ...withExecutionState({ runState: 'RUN_QUEUED', runStateReason: WAITING_FOR_AGENT_REASON }), runStartedBy: startedBy, runOnBehalfOfUserId, ...depthReset(startedBy) },
      })
      return count === 1 ? 'waiting' : 'skipped'
    }
    const { count } = await tx.task.updateMany({
      where: read,
      data: {
        ...withExecutionState({ runState: 'RUN_ACTIVE', runStateReason: SLOT_TAKEN_REASON }), runStartedBy: startedBy, runOnBehalfOfUserId, runId: null,
        lastWorkedAt: new Date(), ...depthReset(startedBy),
      },
    })
    if (count === 1) startBegins(taskId)
    return count === 1 ? 'claimed' : 'skipped'
  })
  if (result !== 'skipped') await notifyBoardsOfTasks([taskId])
  if (result === 'held') await tellHeldUnread(taskId)
  if (result === 'heldForOwner') await tellNewOwner(taskId)
  return result
}

export type NextClaim = { id: string; title: string; startedBy: ExplicitStarter }

/**
 * When the pair's slot is free, steps the first task in the agent's line (in rank order) to RUN_ACTIVE and returns
 * it with what started it. Null when the slot is held or the line is empty. One nobody has read since it was reworded
 * is held on the way, and the next one taken.
 */
export async function claimNext(agentId: string, projectId: string): Promise<NextClaim | null> {
  const { claim, held } = await prisma.$transaction(async (tx) => {
    await lockPair(tx, agentId, projectId)
    if (await slotHeld(tx, agentId, projectId)) return { claim: null, held: [] }
    const unread = await holdUnreadFirst(tx, agentId, projectId)
    return { claim: await takeFirst(tx, agentId, projectId), held: unread }
  })
  await notifyBoardsOfTasks([...held.map(h => h.id), ...(claim ? [claim.id] : [])])
  for (const h of held) await (h.forOwner ? tellNewOwner(h.id) : tellHeldUnread(h.id))
  return claim
}

/** Holds the tasks at the front of the line that somebody has to read first, up to the first that may go. */
async function holdUnreadFirst(tx: Tx, agentId: string, projectId: string): Promise<{ id: string; forOwner: boolean }[]> {
  const line = await tx.task.findMany({ where: { assignedAgentId: agentId, projectId, ...IN_LINE }, orderBy: LINE_ORDER, select: { id: true, rewordedAt: true, ownerUnread: true, runStartedBy: true, runOnBehalfOfUserId: true } })
  const forOwner = (t: (typeof line)[number]) => t.ownerUnread && !(startedForAPerson(t.runStartedBy) && t.runOnBehalfOfUserId)
  const first = line.findIndex(t => t.rewordedAt === null && !forOwner(t))
  const held: { id: string; forOwner: boolean }[] = []
  for (const t of first < 0 ? line : line.slice(0, first)) {
    const reworded = t.rewordedAt !== null
    const { count } = await tx.task.updateMany({
      where: { id: t.id, runState: 'RUN_QUEUED', ...(reworded ? { rewordedAt: { not: null } } : { ownerUnread: true }) }, data: reworded ? HELD_UNREAD : HELD_FOR_OWNER,
    })
    if (count === 1) held.push({ id: t.id, forOwner: !reworded })
  }
  return held
}

async function takeFirst(tx: Tx, agentId: string, projectId: string): Promise<NextClaim | null> {
  const next = await tx.task.findFirst({
    where: { AND: [{ assignedAgentId: agentId, projectId, ...IN_LINE, rewordedAt: null }, OWNER_MAY_BE_USED] },
    orderBy: LINE_ORDER,
    select: { id: true, title: true, runStartedBy: true, runOnBehalfOfUserId: true },
  })
  const startedBy = next ? explicitStarterOf(next.runStartedBy) : null
  if (!next || !startedBy) return null
  const { count } = await tx.task.updateMany({
    where: { id: next.id, runState: 'RUN_QUEUED', runStartedBy: startedBy, rewordedAt: null, ...OWNER_MAY_BE_USED },
    data: {
      ...withExecutionState({ runState: 'RUN_ACTIVE', runStateReason: SLOT_TAKEN_REASON }), runStartedBy: startedBy, runId: null,
      lastWorkedAt: new Date(),
      // A start a person asked for keeps their name; any other run is nobody's.
      runOnBehalfOfUserId: startedForAPerson(startedBy) ? next.runOnBehalfOfUserId : null,
    },
  })
  if (count === 1) startBegins(next.id)
  return count === 1 ? { id: next.id, title: next.title, startedBy } : null
}
