/**
 * A task runs on words a member has seen (access.md A10). Someone who can't see a project's work may still write what a
 * task says — its title, description and labels, and the name of the milestone it is due for — and those reach the agent
 * that runs it. So a task they made or reworded says so (`rewordedById`, `rewordedAt`), and no run of it starts until
 * someone who works in the project runs it, schedules it, presses Review, or edits those words. The hold itself is where every start passes: the claim
 * (`agents/taskSlotClaim.ts`) and, for words changed after it, the dispatch that reads them (`dispatchService.ts`).
 *
 * Only a person at the page or through their own connection has read the words; an agent working for them has not.
 */
import { HttpError, prisma } from 'wasp/server'
import { projectsWithWork } from './membership'
import { TASK_LEVELS_MAX } from './planning/parent'
import type { Prisma } from '@prisma/client'
import { NEW_OWNER_REASON, REWORDED_REASON } from '../agents/taskExecutionReasons'
import { personById } from '../server/identity/people'
import { markTaskNotificationsHandled } from '../notifications/handled'
import { notifyBoardsOfTasks } from './boardNotify'
import { withExecutionState } from './executionState'
import { requireId } from './requireId'
import { requireTaskAccess } from './resourceEntitlement'

/** Who an edit of a task is by, or is made for: whether they see the work, and whether they made it themselves. */
export type TaskEditor = {
  userId: string
  seesWork: boolean
  inPerson: boolean
  /** The change to its words they were shown (`rewordedAt`), as their page or `get_task_details` gave it; left out, they were shown none. */
  rewordedAt?: string
}

type WordsFields = { rewordedById: string | null; rewordedAt: Date | null }

/** A member has read what the task says: written with their Run, their start time, their edit or their Review. */
export const READ_BY_A_MEMBER = { rewordedById: null, rewordedAt: null } as const satisfies WordsFields

/** What a task says, as an agent reads it with the task: what a change to which holds its start (the name of its milestone aside). */
export const TASK_WORDS = ['title', 'description', 'labels'] as const

/** What a change of what a task says leaves on it: nothing but for someone who can't see the work. */
export function rewordedBy(editor: TaskEditor | undefined): WordsFields | Record<string, never> {
  return editor && !editor.seesWork ? { rewordedById: editor.userId, rewordedAt: new Date() } : {}
}

/**
 * A milestone's name is read with every task due for it, its own or its nearest ancestor's (get_task_details): renamed
 * by someone who can't see a task's work, that task is held as if its own words had changed, under the same rule.
 */
export async function rewordedWithMilestone(tx: Prisma.TransactionClient, milestoneId: string, userId: string): Promise<void> {
  const due = await tx.$queryRaw<{ id: string; projectId: string }[]>`
    WITH RECURSIVE due AS (
      SELECT id, "projectId" FROM "Task" WHERE "milestoneId" = ${milestoneId}
      UNION SELECT c.id, c."projectId" FROM "Task" c JOIN due ON c."parentId" = due.id WHERE c."milestoneId" IS NULL AND c."operationalSince" IS NULL
    )
    SELECT id, "projectId" FROM due`
  if (due.length === 0) return
  const sees = await projectsWithWork([...new Set(due.map(t => t.projectId))], userId)
  const held = due.filter(t => !sees.has(t.projectId)).map(t => t.id)
  if (held.length > 0) await tx.task.updateMany({ where: { id: { in: held } }, data: rewordedBy({ userId, seesWork: false, inPerson: true }) })
}

/** What a task is moved by: whether it was put under a parent, and whether the milestone it reads may have changed. */
export type WordsBrought = { parent: boolean; milestone: boolean }

/**
 * Words a task is moved to read, rather than written on it: its parent's title, description and labels, and the name
 * of its milestone, its own or its nearest ancestor's (get_task_details reads both). Moved by someone who can't see the
 * task's work, onto words someone who can't see it either wrote, the task is held as if its own words had changed, in
 * that writer's name; so are the tasks beneath it that take their milestone from it. A writer not known (an agent's,
 * or one before Activity kept it) counts as someone who can't see it, and the hold is in the mover's name. Whoever
 * moves it seeing its work holds nothing: they chose what it reads.
 */
export async function heldForWordsBrought(tx: Prisma.TransactionClient, taskIds: readonly string[], mover: string | undefined, brought: WordsBrought): Promise<void> {
  if (!mover || taskIds.length === 0 || (!brought.parent && !brought.milestone)) return
  // Each moved task (`start`) and those beneath it that read its milestone, with the milestone each reads now.
  const rows = await tx.$queryRaw<{ id: string; start: string; projectId: string; parentId: string | null; milestoneId: string | null }[]>`
    WITH RECURSIVE up AS (
      SELECT id AS start, id, "parentId", "milestoneId", "operationalSince", 0 AS depth FROM "Task" WHERE id = ANY(${[...taskIds]}::text[])
      UNION ALL SELECT up.start, p.id, p."parentId", p."milestoneId", p."operationalSince", up.depth + 1 FROM "Task" p JOIN up ON p.id = up."parentId"
        WHERE up."milestoneId" IS NULL AND up."operationalSince" IS NULL AND up.depth < ${TASK_LEVELS_MAX}
    ), reads AS (
      SELECT DISTINCT ON (start) start, "milestoneId" FROM up WHERE "milestoneId" IS NOT NULL ORDER BY start, depth
    ), down AS (
      SELECT id, id AS start FROM "Task" WHERE id = ANY(${[...taskIds]}::text[])
      UNION SELECT c.id, down.start FROM "Task" c JOIN down ON c."parentId" = down.id WHERE c."milestoneId" IS NULL AND c."operationalSince" IS NULL
    )
    SELECT down.id, down.start, t."projectId", t."parentId", reads."milestoneId"
    FROM down JOIN "Task" t ON t.id = down.id LEFT JOIN reads ON reads.start = down.start`
  const projects = [...new Set(rows.map(r => r.projectId))]
  const moverSees = await projectsWithWork(projects, mover)
  const blind = rows.filter(r => !moverSees.has(r.projectId))
  if (blind.length === 0) return

  const seen = new Map<string, Set<string>>()
  const sees = async (userId: string, projectId: string) => {
    if (!seen.has(userId)) seen.set(userId, await projectsWithWork(projects, userId))
    return seen.get(userId)!.has(projectId)
  }
  const namers = new Map<string, string | null>()
  const held = new Map<string, string>()
  for (const r of blind) {
    if (brought.parent && r.id === r.start && r.parentId) {
      const writer = await wordsWriter(tx, r.parentId)
      if (!writer || !(await sees(writer, r.projectId))) held.set(r.id, writer ?? mover)
    }
    if (brought.milestone && r.milestoneId && !held.has(r.id)) {
      if (!namers.has(r.milestoneId)) namers.set(r.milestoneId, await milestoneNamer(tx, r.milestoneId))
      const namer = namers.get(r.milestoneId)!
      if (!namer || !(await sees(namer, r.projectId))) held.set(r.id, namer ?? mover)
    }
  }
  const byWriter = new Map<string, string[]>()
  for (const [taskId, writer] of held) byWriter.set(writer, [...(byWriter.get(writer) ?? []), taskId])
  for (const [writer, ids] of byWriter) {
    await tx.task.updateMany({ where: { id: { in: ids } }, data: rewordedBy({ userId: writer, seesWork: false, inPerson: true }) })
  }
}

/** Who last wrote what a task says: who changed it unread, else the person of its last such change; null if not known. */
async function wordsWriter(tx: Prisma.TransactionClient, taskId: string): Promise<string | null> {
  const task = await tx.task.findUnique({ where: { id: taskId }, select: { rewordedById: true } })
  if (task?.rewordedById) return task.rewordedById
  const [last] = await tx.$queryRaw<{ userId: string | null }[]>`
    SELECT "userId" FROM "TaskActivity" WHERE "taskId" = ${taskId}
      AND (kind = 'CREATED' OR (kind = 'EDITED' AND jsonb_exists_any(detail->'fields', ARRAY['title', 'description', 'labels'])))
    ORDER BY "createdAt" DESC LIMIT 1`
  return last?.userId ?? null
}

/** Who last named a milestone, made or renamed it; null if not known. */
async function milestoneNamer(tx: Prisma.TransactionClient, milestoneId: string): Promise<string | null> {
  const [last] = await tx.$queryRaw<{ userId: string | null }[]>`
    SELECT "userId" FROM "MilestoneActivity" WHERE "milestoneId" = ${milestoneId}
      AND (kind = 'CREATED' OR (kind = 'EDITED' AND jsonb_exists(detail->'fields', 'name')))
    ORDER BY "createdAt" DESC LIMIT 1`
  return last?.userId ?? null
}

/**
 * Once a member's own edit of the words is saved: it counts as having read them only where it names the change it was
 * shown. From a page opened before that change, or one that names none, the edit is kept and so is the hold.
 */
export async function readByEditing(taskId: string, editor: TaskEditor | undefined): Promise<void> {
  if (!editor?.seesWork || !editor.inPerson || !editor.rewordedAt) return
  if (await readAsOf(taskId, editor.rewordedAt)) await goOnOnceRead(taskId)
}

/** Marks the words read if this is still the last change to them. Whether it was; a time that is not one is none. */
async function readAsOf(taskId: string, rewordedAt: string): Promise<boolean> {
  const read = new Date(rewordedAt)
  if (Number.isNaN(read.getTime())) return false
  return (await prisma.task.updateMany({ where: { id: taskId, rewordedAt: read }, data: READ_BY_A_MEMBER })).count === 1
}

/**
 * Lets a held start go on once the words are read, or its new owner has read the task (owner/changeOwner.ts): back in its agent's line, started by whoever or whatever started it,
 * and taken now if the agent is free. A task that was not held is left as it is.
 */
export async function goOnOnceRead(taskId: string): Promise<void> {
  const { count } = await prisma.task.updateMany({
    where: { id: taskId, runState: 'RUN_BLOCKED', archived: false, OR: [{ runStateReason: REWORDED_REASON, rewordedAt: null }, { runStateReason: NEW_OWNER_REASON, ownerUnread: false }] },
    data: withExecutionState({ runState: 'RUN_QUEUED', runStateReason: null }),
  })
  if (count === 0) return
  await notifyBoardsOfTasks([taskId])
  await markTaskNotificationsHandled(taskId)
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true, assignedAgent: true } })
  if (!task?.assignedAgent) return
  // Loaded when used: the runner reaches the task services, which reach here.
  const { taskRunner } = await import('../agents/TaskRunner')
  await taskRunner.triggerNext(task.assignedAgent, task.projectId)
}

export type ReviewTaskWordsArgs = {
  taskId: string
  /** When the words the person read were changed, as the page was given it: words changed since are not read. */
  rewordedAt: string
}

const CHANGED_SINCE = 'What this task says was changed again meanwhile. Read it, then press Review. Nothing was changed.'

/** Review: someone who works in the project has read what the task says, and what it held goes on. */
export const reviewTaskWords = async (args: ReviewTaskWordsArgs, context: { user?: { id: string } | null }): Promise<{ ok: true }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(args?.taskId, 'task')
  await requireTaskAccess(args.taskId, context.user.id, 'Reviewing what this task says')
  if (typeof args.rewordedAt !== 'string' || Number.isNaN(Date.parse(args.rewordedAt))) throw new HttpError(400, 'Say which change was read. Nothing was changed.')
  if (!(await readAsOf(args.taskId, args.rewordedAt))) {
    // Someone else reviewed it first, or ran it: there is nothing left to read.
    const now = await prisma.task.findUnique({ where: { id: args.taskId }, select: { rewordedAt: true } })
    if (now?.rewordedAt) throw new HttpError(409, CHANGED_SINCE)
    return { ok: true }
  }
  await goOnOnceRead(args.taskId)
  return { ok: true }
}

/** Who changed what a task says, and when, for hq's own page; null once a member has read it. */
export type TaskReworded = { byName: string; at: string }

export async function rewordedOf(task: WordsFields): Promise<TaskReworded | null> {
  if (!task.rewordedAt) return null
  return { byName: task.rewordedById ? (await personById(task.rewordedById)).name : 'Someone', at: task.rewordedAt.toISOString() }
}

/** The tasks' ids with who reworded each, named as the reader is shown people. */
export async function rewordersOf(taskIds: string[], db: Pick<Prisma.TransactionClient, 'task'> = prisma): Promise<Map<string, string>> {
  if (taskIds.length === 0) return new Map()
  const rows = await db.task.findMany({ where: { id: { in: taskIds }, rewordedById: { not: null } }, select: { id: true, rewordedById: true } })
  const named = await Promise.all(rows.map(async r => [r.id, (await personById(r.rewordedById!)).name] as const))
  return new Map(named)
}
