/**
 * What a task waits on (records.md RM6): any task, in any project. It is said and nothing more: no run is held, started
 * or stopped because of it. The task says it (access.md A15), so who plans its project sets and clears it, and the other
 * task is neither changed nor told. No auth, no HTTP: `blockerOperations.ts` and the tools check who may.
 */
import { HttpError, prisma } from 'wasp/server'
import { BLOCKED_BY_MAX, type TaskState } from '@agenthix/core'
import { triggerSnapshotPush } from '../../server/dashboard/debouncedPush'
import { notifyBoardsOfTasks } from '../boardNotify'
import { NOTHING_CHANGED } from '../membership'
import { atOnce } from './atOnce'
import { taskProjectsFilter } from '../taskAccess'
import { recordTaskActivity, type TaskActor } from '../taskActivity'

export const BLOCKER_NOT_FOUND = `The task to wait on was not found. ${NOTHING_CHANGED}`
/** Says nothing of what is between the two: it may be where the person can't see. */
export const WOULD_WAIT_ON_ITSELF = `A task can't wait on itself, or on one that already waits on it. ${NOTHING_CHANGED}`
export const TOO_MANY_BLOCKERS = `A task waits on at most ${BLOCKED_BY_MAX} others. ${NOTHING_CHANGED}`

declare const checked: unique symbol
/** The id of a task this one may wait on: only `checkedBlocker` makes one. */
export type CheckedBlockerId = string & { [checked]: true }

/** `opens`: whether the person sees the tasks of a project. One they can't and one that isn't there are refused alike. */
export async function checkedBlocker(blockedById: unknown, opens: (projectId: string) => Promise<boolean>): Promise<CheckedBlockerId> {
  const task = typeof blockedById === 'string' && blockedById
    ? await prisma.task.findUnique({ where: { id: blockedById }, select: { id: true, projectId: true } })
    : null
  if (!task || !(await opens(task.projectId))) throw new HttpError(404, BLOCKER_NOT_FOUND)
  return task.id as CheckedBlockerId
}

export type BlockerChange = { add?: readonly CheckedBlockerId[]; remove?: readonly string[] }

/**
 * Changes what a task waits on, all of it or nothing. Under one lock, as a parent is: two changes at once could leave
 * two tasks each waiting on the other. Answers whether anything changed.
 */
export async function changeBlockers(taskId: string, { add = [], remove = [] }: BlockerChange, actor: TaskActor): Promise<boolean> {
  const changed = await atOnce(() => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('task-block'), 0)`
    const gone = await tx.taskBlock.deleteMany({ where: { taskId, blockedById: { in: [...remove] } } })
    if (add.length === 0) return gone.count > 0
    // Everything that waits on this task, however far, and the task itself: none of it may be waited on.
    const waiting = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE waits AS (
        SELECT ${taskId}::text AS id UNION SELECT b."taskId" FROM "TaskBlock" b JOIN waits ON b."blockedById" = waits.id
      )
      SELECT id FROM waits`
    const behind = new Set(waiting.map(w => w.id))
    if (add.some(id => behind.has(id))) throw new HttpError(409, WOULD_WAIT_ON_ITSELF)
    const made = await tx.taskBlock.createMany({ data: add.map(blockedById => ({ taskId, blockedById })), skipDuplicates: true })
    if (made.count > 0 && (await tx.taskBlock.count({ where: { taskId } })) > BLOCKED_BY_MAX) throw new HttpError(400, TOO_MANY_BLOCKERS)
    return gone.count + made.count > 0
  }), BLOCKER_NOT_FOUND)
  if (!changed) return false
  await recordTaskActivity({ taskId, kind: 'EDITED', actor, detail: { fields: ['blockedBy'] } })
  await notifyBoardsOfTasks([taskId])
  triggerSnapshotPush()
  return true
}

export type Blocker = { id: string; key: string; title: string; state: TaskState; due: Date | null; project: { id: string; key: string; name: string } }

/** `unseen`: how many more are in projects the reader can't see, and nothing else of them (access.md A14). */
export type TaskBlockers = { blockers: Blocker[]; unseen: number }

export async function readBlockers(taskId: string, readerId: string): Promise<TaskBlockers> {
  const [total, rows] = await Promise.all([
    prisma.taskBlock.count({ where: { taskId } }),
    prisma.task.findMany({
      where: { blocks: { some: { taskId } }, project: taskProjectsFilter(readerId) },
      select: { id: true, number: true, title: true, state: true, planFinish: true, project: { select: { id: true, key: true, name: true } } },
      orderBy: [{ projectId: 'asc' }, { number: 'asc' }],
    }),
  ])
  return {
    blockers: rows.map(t => ({ id: t.id, key: `${t.project.key}-${t.number}`, title: t.title, state: t.state, due: t.planFinish, project: t.project })),
    unseen: total - rows.length,
  }
}

/** Those a task waits on that this person can't see: what taking off the number out of sight takes off. */
export async function blockersOutOfSight(taskId: string, readerId: string): Promise<string[]> {
  // Every one but those they see: `NOT` over the filter would leave out a project where one of its columns is null.
  const [all, seen] = await Promise.all([
    prisma.taskBlock.findMany({ where: { taskId }, select: { blockedById: true } }),
    prisma.taskBlock.findMany({ where: { taskId, blockedBy: { project: taskProjectsFilter(readerId) } }, select: { blockedById: true } }),
  ])
  const shown = new Set(seen.map(b => b.blockedById))
  return all.map(b => b.blockedById).filter(id => !shown.has(id))
}
