/**
 * A task's activity: one row per thing that happened to it, with who did it and when (the task page's Activity).
 * Recorded where each thing happens: the task services for edits, moves, assignment, comments and archiving, the
 * run paths for a run's start and end, and the request answers for approvals. Who is a person, an agent, or null
 * when HQ itself did it (the finished-task sweep, a run's limit).
 *
 * A record that cannot be written is logged, never thrown: what happened has happened, and the record must not
 * undo it. A run's rows are one of each kind per run (the `[runId, kind]` key), so a repeat is skipped.
 */
import { prisma } from 'wasp/server'
import type { Prisma, TaskActivityKind } from '@prisma/client'
import { Logger } from '../server/utils/logger'

const logger = new Logger('TaskActivity')

/** `via`: the name of the connection the person acted through, when they did. */
export type TaskActor = { kind: 'person'; userId: string; via?: string } | { kind: 'agent'; agentId: string } | null

/** What changed, by kind. Ids, never names: a name is read when the activity is shown. */
export type TaskActivityDetail =
  /** `aboutTaskIds`: the subtasks a parent's line is about. Read to decide who is named, and never sent (`taskActivityQueries.ts`). */
  | { fields: string[]; aboutTaskIds?: string[] }
  | { fromColumnId: string | null; toColumnId: string | null }
  /** `…UserId`: a person, or their connection by its name (`…Via`). */
  | { fromAgentId: string | null; toAgentId: string | null; fromUserId?: string; fromVia?: string | null; toUserId?: string; toVia?: string | null; /** A person's name, as the reader is told it: added when it is read. */ fromName?: string; toName?: string }
  | { fromUserId?: string; toUserId?: string }
  | { number: number | null; startedBy?: string; reason?: string | null }
  | { commentId: string; parentId: string | null }
  | { runId: string; messageId: string; agentId: string | null }
  | Record<string, never>

export type TaskActivityEntry = {
  taskId: string
  kind: TaskActivityKind
  actor: TaskActor
  detail?: TaskActivityDetail
  runId?: string | null
}

type Db = Pick<Prisma.TransactionClient, 'taskActivity'>

function row(e: TaskActivityEntry): Prisma.TaskActivityCreateManyInput {
  return {
    taskId: e.taskId,
    kind: e.kind,
    userId: e.actor?.kind === 'person' ? e.actor.userId : null,
    viaConnection: e.actor?.kind === 'person' ? e.actor.via ?? null : null,
    agentId: e.actor?.kind === 'agent' ? e.actor.agentId : null,
    runId: e.runId ?? null,
    detail: (e.detail ?? {}) as Prisma.InputJsonValue,
  }
}

export async function recordTaskActivity(entries: TaskActivityEntry | TaskActivityEntry[], db: Db = prisma): Promise<void> {
  const list = Array.isArray(entries) ? entries : [entries]
  if (list.length === 0) return
  try {
    await db.taskActivity.createMany({ data: list.map(row), skipDuplicates: true })
  } catch (err) {
    logger.error(`could not record ${list.map(e => `${e.kind} on ${e.taskId}`).join(', ')}`, err)
  }
}

/** Who a queuer is, as the activity names them: a person, or an agent (its session is not kept here). */
export function actorOf(who: { kind: 'person'; userId: string; via?: string } | { kind: 'agent'; agentId: string } | null | undefined): TaskActor {
  if (!who) return null
  return who.kind === 'person' ? personActor(who.userId, who.via) : { kind: 'agent', agentId: who.agentId }
}

export function personActor(userId: string, via?: string | null): TaskActor {
  return { kind: 'person', userId, ...(via ? { via } : {}) }
}

/** The content fields an edit changed, compared with what the task held before. */
export function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return Object.keys(after).filter(k => after[k] !== undefined && JSON.stringify(after[k]) !== JSON.stringify(before[k]))
}
