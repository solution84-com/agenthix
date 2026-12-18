/**
 * A task's parent (adr-0233): at most one, of any type, in any project, up to eight levels. A circle is refused, and more
 * levels. No auth, no HTTP: the operations check who may change which task, and `checkedParent` that they can open the parent.
 *
 * Every change of a parent in hq is made here, under one lock for all of them, since two at once, each harmless, can
 * close a circle between them, or pass the last level (records.md RM10, RM10a).
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { triggerSnapshotPush } from '../../server/dashboard/debouncedPush'
import { notifyProjectBoards } from '../boardNotify'
import { NOTHING_CHANGED } from '../membership'
import { atOnce } from './atOnce'
import { refuseAcross } from './privateTasks'
import { recordTaskActivity, type TaskActor } from '../taskActivity'
import { heldForWordsBrought } from '../taskWords'

type Tx = Prisma.TransactionClient

/** One that isn't there and one the person can't open are refused in the same words (access.md A3). */
export const PARENT_NOT_FOUND = `The parent was not found. ${NOTHING_CHANGED}`
/** Nothing in a closed project changes, what is beneath its tasks included. Taking one off stays: it is the subtask's change. */
export const PARENT_CLOSED = `That task is in a closed project, so nothing new goes under it. ${NOTHING_CHANGED}`
/** What is private and what others read stay apart (access.md A15). */
const ACROSS = {
  privateTask: `A task in Your space can't go under a project's task: it would count in everyone's total. ${NOTHING_CHANGED}`,
  sharedTask: `A project's task can't go under one in Your space: the project's people would see its name. ${NOTHING_CHANGED}`,
}
/** Says nothing of what is between the two: it may be where the person can't see. */
export const WOULD_BE_A_CIRCLE = `A task can't go under itself, or under one that is already beneath it. ${NOTHING_CHANGED}`

/** How many levels of tasks there may be, one with no parent counted as the first (RM10a). */
export const TASK_LEVELS_MAX = 8
/** Says nothing of where the levels are: some may be where the person can't see. */
export const TOO_MANY_LEVELS = `Tasks can be ${TASK_LEVELS_MAX} levels deep. Put it higher up, or start a new task. ${NOTHING_CHANGED}`

declare const checked: unique symbol
/** A parent's id, known to be one the person may put a task under: only `checkedParent` makes one. */
export type CheckedParentId = string & { [checked]: true }

/** A task whose subtasks the person looks at: in a filter, say. One they can't open answers as one that isn't there. */
export async function seenParent(parentId: unknown, opens: (projectId: string) => Promise<boolean>): Promise<{ id: string; project: { closedAt: Date | null; personalOwnerId: string | null } }> {
  const parent = typeof parentId === 'string' && parentId
    ? await prisma.task.findUnique({ where: { id: parentId }, select: { id: true, projectId: true, project: { select: { closedAt: true, personalOwnerId: true } } } })
    : null
  if (!parent || !(await opens(parent.projectId))) throw new HttpError(404, PARENT_NOT_FOUND)
  return parent
}

/**
 * `opens`: whether the person sees the tasks of a project. undefined leaves the parent as it is, null takes it off.
 * `what`: the tasks it is for, by id, each of which may stay where it is; or the project of one still to be made. What could
 * not go there is refused before anything else is written or made. `placeUnder` asks all of it again.
 */
export async function checkedParent(
  parentId: unknown, opens: (projectId: string) => Promise<boolean>, what: { taskIds: readonly string[] } | { projectId: string },
): Promise<CheckedParentId | null | undefined> {
  if (parentId === undefined || parentId === null) return parentId
  const parent = await seenParent(parentId, opens)
  const moving = 'projectId' in what ? [{ id: null, projectId: what.projectId }]
    : (await prisma.task.findMany({ where: { id: { in: [...what.taskIds] } }, select: { id: true, parentId: true, projectId: true } })).filter(t => t.parentId !== parent.id)
  if (moving.length > 0) {
    refuseJoining(parent.project)
    await refuseAcross(moving.map(t => t.projectId), parent.project.personalOwnerId, ACROSS)
    const above = await withWhatItIsUnder(parent.id)
    // A circle is said as one, by `placeUnder`.
    if (!moving.some(t => t.id !== null && above.has(t.id))) refuseMoreLevels(above, 1)
  }
  return parent.id as CheckedParentId
}

/** Nothing new goes under a task of a closed project. */
function refuseJoining(project: { closedAt: Date | null }): void {
  if (project.closedAt !== null) throw new HttpError(409, PARENT_CLOSED)
}

/** `above`: the new parent and all it is under. `levels`: those of what goes under it, its own counted. */
function refuseMoreLevels(above: ReadonlySet<string>, levels: number): void {
  if (above.size + levels > TASK_LEVELS_MAX) throw new HttpError(409, TOO_MANY_LEVELS)
}

/** How many levels the tallest of these has, its own counted; no further than would be refused, so a circle written by hand ends. */
async function levelsOf(taskIds: readonly string[], tx: Tx): Promise<number> {
  const [row] = await tx.$queryRaw<{ levels: number | null }[]>`
    WITH RECURSIVE down AS (
      SELECT id, 1 AS level FROM "Task" WHERE id = ANY(${[...taskIds]}::text[])
      UNION SELECT c.id, down.level + 1 FROM "Task" c JOIN down ON c."parentId" = down.id WHERE down.level < ${TASK_LEVELS_MAX}
    )
    SELECT max(level)::int AS levels FROM down`
  return row?.levels ?? 0
}

/** Holds every parent in hq as it is until the transaction ends. Taken before any other lock a transaction takes. */
export async function lockParents(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('task-parent'), 0)`
}

/** A task and everything it is under. `UNION` drops a task it already has, so a circle written by hand ends. */
export async function withWhatItIsUnder(taskId: string, db: Pick<Tx, '$queryRaw'> = prisma): Promise<Set<string>> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE up AS (
      SELECT id, "parentId" FROM "Task" WHERE id = ${taskId}
      UNION SELECT p.id, p."parentId" FROM "Task" p JOIN up ON p.id = up."parentId"
    )
    SELECT id FROM up`
  return new Set(rows.map(r => r.id))
}

/** A task and everything beneath it, at every level. */
export async function withWhatIsBeneath(taskId: string): Promise<Set<string>> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE down AS (
      SELECT id FROM "Task" WHERE id = ${taskId}
      UNION SELECT c.id FROM "Task" c JOIN down ON c."parentId" = down.id
    )
    SELECT id FROM down`
  return new Set(rows.map(r => r.id))
}

/** A task put under another, or taken off one: what its Activity and its parents' say, and whose boards it is on. */
export type Placed = { taskId: string; projectId: string; from: string | null; to: string | null }

/**
 * Puts these tasks under `parentId`, or, with null, takes each off its parent: all of them, or none. One already there
 * is left alone. Answers the ones that moved, for `sayPlaced` once the transaction is through.
 */
export async function placeUnder(tx: Tx, taskIds: readonly string[], parentId: CheckedParentId | null): Promise<Placed[]> {
  await lockParents(tx)
  const tasks = await tx.task.findMany({ where: { id: { in: [...taskIds] } }, select: { id: true, projectId: true, parentId: true } })
  const moving = tasks.filter(t => t.parentId !== parentId)
  if (parentId !== null) {
    // Held before the tasks, so it can't be deleted until they are under it.
    await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ${parentId} FOR KEY SHARE`
    const above = await withWhatItIsUnder(parentId, tx)
    // Deleted since it was checked.
    if (above.size === 0) throw new HttpError(404, PARENT_NOT_FOUND)
    if (tasks.some(t => above.has(t.id))) throw new HttpError(409, WOULD_BE_A_CIRCLE)
    if (moving.length > 0) {
      // Its project is held too, so it isn't closed until they are under it.
      await tx.$queryRaw`SELECT p.id FROM "Project" p JOIN "Task" t ON t."projectId" = p.id WHERE t.id = ${parentId} FOR SHARE OF p`
      const { project } = await tx.task.findUniqueOrThrow({ where: { id: parentId }, select: { project: { select: { closedAt: true, personalOwnerId: true } } } })
      refuseJoining(project)
      await refuseAcross(moving.map(t => t.projectId), project.personalOwnerId, ACROSS, tx)
      refuseMoreLevels(above, await levelsOf(moving.map(t => t.id), tx))
    }
  }
  await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ANY(${moving.map(t => t.id)}::text[]) ORDER BY id FOR NO KEY UPDATE`
  await tx.task.updateMany({ where: { id: { in: moving.map(t => t.id) } }, data: { parentId } })
  return moving.map(t => ({ taskId: t.id, projectId: t.projectId, from: t.parentId, to: parentId }))
}

/**
 * Both sides' Activity and boards, once tasks moved. The task says its parent changed and the parent that its subtasks
 * did, each with who did it, and neither names the other: whoever reads one may not be able to open the other
 * (access.md A14, A16), nor is an agent named to who can't see the task it moved. `said`: the tasks' own lines are written by the caller, with what else it changed.
 */
export async function sayPlaced(placed: readonly Placed[], actor: TaskActor | undefined, { said = false } = {}): Promise<void> {
  if (placed.length === 0) return
  const parents = [...new Set(placed.flatMap(p => [p.from, p.to]).filter((id): id is string => id !== null))]
  if (actor !== undefined) {
    const lines = [
      ...(said ? [] : placed.map(p => ({ taskId: p.taskId, detail: { fields: ['parentId'] } }))),
      ...parents.map(taskId => ({ taskId, detail: { fields: ['subtasks'], aboutTaskIds: placed.filter(p => p.from === taskId || p.to === taskId).map(p => p.taskId) } })),
    ]
    await recordTaskActivity(lines.map(line => ({ ...line, kind: 'EDITED' as const, actor })))
  }
  const theirs = await prisma.task.findMany({ where: { id: { in: parents } }, select: { projectId: true } })
  for (const projectId of new Set([...placed, ...theirs].map(p => p.projectId))) await notifyProjectBoards(projectId)
  triggerSnapshotPush()
}

/** `placeUnder` by itself, and said. Answers how many moved. `mover`: the person it is done by or for (taskWords.ts). */
export async function setParent(taskIds: readonly string[], parentId: CheckedParentId | null, actor: TaskActor, mover?: string): Promise<number> {
  const placed = await atOnce(() => prisma.$transaction(async (tx) => {
    const moved = await placeUnder(tx, taskIds, parentId)
    await heldForWordsBrought(tx, moved.map(p => p.taskId), mover, { parent: parentId !== null, milestone: true })
    return moved
  }), PARENT_NOT_FOUND)
  await sayPlaced(placed, actor)
  return placed.length
}

/** Takes these off this parent, leaving alone any that is under another by now. Answers how many it took. */
export async function takeOffParent(parentId: string, taskIds: readonly string[], actor: TaskActor): Promise<number> {
  const placed = await atOnce(() => prisma.$transaction(async (tx) => {
    await lockParents(tx)
    const there = await tx.$queryRaw<{ id: string; projectId: string }[]>`SELECT id, "projectId" FROM "Task" WHERE id = ANY(${[...taskIds]}::text[]) AND "parentId" = ${parentId} ORDER BY id FOR NO KEY UPDATE`
    await tx.task.updateMany({ where: { id: { in: there.map(t => t.id) } }, data: { parentId: null } })
    return there.map(t => ({ taskId: t.id, projectId: t.projectId, from: parentId, to: null }))
  }), PARENT_NOT_FOUND)
  await sayPlaced(placed, actor)
  return placed.length
}
