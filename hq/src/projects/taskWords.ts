/**
 * A task runs on words a member has seen (access.md A10). Someone who can't see a project's work may still write a
 * task's title and description, and those reach the agent that runs it. So a task they made or reworded says so
 * (`rewordedById`, `rewordedAt`), and no run of it starts until someone who works in the project runs it, schedules it,
 * presses Review, or edits those words. The hold itself is where every start passes: the claim
 * (`agents/taskSlotClaim.ts`) and, for words changed after it, the dispatch that reads them (`dispatchService.ts`).
 *
 * Only a person at the page or through their own connection has read the words; an agent working for them has not.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { REWORDED_REASON } from '../agents/taskExecutionReasons'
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

/** What a change of a task's title or description leaves on it: nothing but for someone who can't see the work. */
export function rewordedBy(editor: TaskEditor | undefined): WordsFields | Record<string, never> {
  return editor && !editor.seesWork ? { rewordedById: editor.userId, rewordedAt: new Date() } : {}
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
 * Lets a held start go on once the words are read: back in its agent's line, started by whoever or whatever started it,
 * and taken now if the agent is free. A task that was not held is left as it is.
 */
export async function goOnOnceRead(taskId: string): Promise<void> {
  const { count } = await prisma.task.updateMany({
    where: { id: taskId, runState: 'RUN_BLOCKED', runStateReason: REWORDED_REASON, rewordedAt: null, archived: false },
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
