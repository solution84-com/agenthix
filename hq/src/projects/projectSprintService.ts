/**
 * A project's sprints (adr-0176, spec D8, D13, N1, N7): one series per project, one length for every type. A sprint
 * is in progress (current) from when someone starts it until someone finishes it, and at most one is; up to two may
 * be planned ahead. Adding a Backlog task to a sprint commits to it: it moves to To do, on its type's default To do
 * column (N1). A sprint is finished only explicitly, and stays current, overdue, after its last day; its unfinished
 * tasks move on to the next planned sprint (made if there is none) or are left in none, their state and column as
 * they were. Starting and finishing are `sprintTurn.ts`. A sprint board is any board filtered to a sprint.
 *
 * Every change to the series takes the project's sprint lock, so a task is never planned into a sprint being
 * finished, and two finishes (or starts) at once finish (or start) one. A finish is of the one in
 * progress, so a repeated finish finds none and is refused. No auth, no HTTP: sprintOperations.ts checks who may.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { stateOnSprintAdd } from '@agenthix/core'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { notifyBoardsOfTasks } from './boardNotify'
import { recordTaskActivity, type TaskActor } from './taskActivity'
import { recordEvent } from '../events/record'
import { moveTask } from './taskColumnService'
import type { OrderPlace } from './taskPlace'
import {
  nextSpan, sprintTitle, relaidUpcoming, SPRINT_GOAL_MAX_LENGTH, SPRINT_NAME_MAX_LENGTH, seriesDays, seriesParts, sortedSeries,
  spanFrom, sprintDaysProblem, UPCOMING_SPRINTS_MAX,
} from './sprintSeries'

type Tx = Prisma.TransactionClient

export const SPRINT_SELECT = {
  id: true, projectId: true, number: true, name: true, goal: true, startDate: true, finishDate: true, startedAt: true, finishedAt: true,
  unfinishedCount: true, unfinishedMovedOn: true,
} satisfies Prisma.SprintSelect

export type SprintRow = Prisma.SprintGetPayload<{ select: typeof SPRINT_SELECT }>

export const SPRINT_FINISHED = 'That sprint is finished: its record is kept as it was. Nothing was changed.'
export const SPRINTS_ALREADY_STARTED = 'This project has sprints already: plan the next one instead. Nothing was changed.'
export const NO_SPRINTS = 'This project has no sprints yet: start them first. Nothing was changed.'

export const SPRINT_NOT_FOUND = 'Sprint not found'
const NOT_THE_SPRINTS_PROJECT = "Every task planned into a sprint is one of the sprint's project's. Nothing was changed."

export async function lockSeries(tx: Tx, projectId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sprint-series'), hashtext(${projectId}))`
}

export function seriesOf(db: Tx | typeof prisma, projectId: string): Promise<SprintRow[]> {
  return db.sprint.findMany({ where: { projectId }, select: SPRINT_SELECT, orderBy: { number: 'asc' } })
}

export async function sprintOf(sprintId: string): Promise<SprintRow & { projectId: string }> {
  const s = await prisma.sprint.findUnique({ where: { id: sprintId }, select: SPRINT_SELECT })
  if (!s) throw new HttpError(404, SPRINT_NOT_FOUND)
  return s
}

function optionalText(raw: unknown, max: number, what: string): string | null {
  if (raw === null) return null
  if (typeof raw !== 'string') throw new HttpError(400, `${what} must be text. Nothing was changed.`)
  const text = raw.trim()
  if (text.length > max) throw new HttpError(400, `${what} is at most ${max} characters. Nothing was changed.`)
  return text === '' ? null : text
}

/** Starts the project's series: Sprint 1, from `startDate`, `days` long, in progress. */
export async function startSprints(projectId: string, params: { startDate: Date; days: number }, actor: TaskActor = null): Promise<SprintRow> {
  const problem = sprintDaysProblem(params.days)
  if (problem) throw new HttpError(400, problem)
  if (!(params.startDate instanceof Date) || Number.isNaN(params.startDate.getTime())) throw new HttpError(400, 'Say the day the first sprint begins. Nothing was changed.')
  const created = await prisma.$transaction(async (tx) => {
    await lockSeries(tx, projectId)
    if ((await seriesOf(tx, projectId)).length > 0) throw new HttpError(409, SPRINTS_ALREADY_STARTED)
    const sprint = await tx.sprint.create({ data: { projectId, number: 1, ...spanFrom(params.startDate, params.days), startedAt: new Date() }, select: SPRINT_SELECT })
    await recordEvent(tx, projectId, { kind: 'SPRINT_STARTED', sprint, title: sprintTitle(sprint) }, actor)
    return sprint
  })
  triggerSnapshotPush()
  return created
}

export async function createNext(tx: Tx, projectId: string, series: SprintRow[]): Promise<SprintRow> {
  const newest = sortedSeries(series).at(-1)!
  return tx.sprint.create({
    data: { projectId, number: newest.number + 1, ...nextSpan(newest, seriesDays(series)!) },
    select: SPRINT_SELECT,
  })
}

/** Plans the next sprint in the series ahead: at most two are planned at a time. */
export async function addNextSprint(projectId: string): Promise<SprintRow> {
  const created = await prisma.$transaction(async (tx) => {
    await lockSeries(tx, projectId)
    const series = await seriesOf(tx, projectId)
    if (series.length === 0) throw new HttpError(409, NO_SPRINTS)
    if (seriesParts(series).upcoming.length >= UPCOMING_SPRINTS_MAX) {
      throw new HttpError(409, `Up to ${UPCOMING_SPRINTS_MAX} sprints can be planned ahead. Nothing was changed.`)
    }
    return createNext(tx, projectId, series)
  })
  triggerSnapshotPush()
  return created
}

/**
 * The series' new length: the sprint in progress keeps its dates, as it is under way; the planned ones follow it, or,
 * with none in progress, the last finished.
 */
export async function setSprintLength(projectId: string, days: number): Promise<SprintRow[]> {
  const problem = sprintDaysProblem(days)
  if (problem) throw new HttpError(400, problem)
  return prisma.$transaction(async (tx) => {
    await lockSeries(tx, projectId)
    const series = await seriesOf(tx, projectId)
    const { current, upcoming, past } = seriesParts(series)
    const after = current ?? past[0]
    if (!after) throw new HttpError(409, NO_SPRINTS)
    if (upcoming.length === 0) {
      // The series' length is its newest sprint's: with none ahead, the next is planned at the new length.
      const newest = sortedSeries(series).at(-1)!
      const next = await tx.sprint.create({ data: { projectId, number: newest.number + 1, ...nextSpan(after, days) }, select: SPRINT_SELECT })
      return [...series, next]
    }
    for (const s of relaidUpcoming(after, upcoming, days)) {
      await tx.sprint.update({ where: { id: s.id }, data: { startDate: s.startDate, finishDate: s.finishDate } })
    }
    return seriesOf(tx, projectId)
  })
}

/** Renames a sprint (its number stays) or sets its goal; null clears either. */
export async function updateProjectSprint(sprintId: string, params: { name?: unknown; goal?: unknown }): Promise<SprintRow> {
  await sprintOf(sprintId)
  const data: { name?: string | null; goal?: string | null } = {}
  if (params.name !== undefined) data.name = optionalText(params.name, SPRINT_NAME_MAX_LENGTH, "A sprint's name")
  if (params.goal !== undefined) data.goal = optionalText(params.goal, SPRINT_GOAL_MAX_LENGTH, "A sprint's goal")
  return prisma.sprint.update({ where: { id: sprintId }, data, select: SPRINT_SELECT })
}

/**
 * Plans tasks into a sprint not finished. A Backlog task moves to To do, on its type's default column (N1); any other
 * keeps its state. With one task, `place` puts it in the project's order (the sprint list's order is the rank).
 */
export async function planIntoSprint(sprintId: string, taskIds: string[], place: OrderPlace = {}, actor: TaskActor = null): Promise<string[]> {
  const sprint = await sprintOf(sprintId)
  const ids = [...new Set(taskIds)]
  if (ids.length === 0) return []
  const reorders = !!(place.afterTaskId || place.beforeTaskId)
  if (reorders && ids.length !== 1) throw new HttpError(400, 'A place in the order is given for one task at a time. Nothing was changed.')

  const tasks = await prisma.$transaction(async (tx) => {
    await lockSeries(tx, sprint.projectId)
    const fresh = await tx.sprint.findUnique({ where: { id: sprintId }, select: { finishedAt: true } })
    if (!fresh || fresh.finishedAt) throw new HttpError(409, SPRINT_FINISHED)
    const found = await tx.task.findMany({
      where: { id: { in: ids } },
      select: { id: true, projectId: true, archived: true, state: true, sprintId: true },
    })
    if (found.length !== ids.length || found.some(t => t.projectId !== sprint.projectId)) {
      throw new HttpError(400, NOT_THE_SPRINTS_PROJECT)
    }
    if (found.some(t => t.archived)) throw new HttpError(400, 'An archived task is not planned: bring it back first. Nothing was changed.')
    const leaving = await tx.sprint.findMany({ where: { id: { in: found.map(t => t.sprintId).filter((s): s is string => !!s) }, finishedAt: { not: null } }, select: { id: true } })
    if (leaving.length > 0) throw new HttpError(409, 'A task in a finished sprint stays in its record. Nothing was changed.')
    await tx.task.updateMany({ where: { id: { in: ids } }, data: { sprintId } })
    return found
  })

  for (const t of tasks) {
    const committed = stateOnSprintAdd(t.state)
    if (committed !== t.state) await moveTask(t.id, { state: committed, ...place }, actor)
    else if (reorders) await moveTask(t.id, place, actor)
  }
  const changed = tasks.filter(t => t.sprintId !== sprintId).map(t => t.id)
  await recordTaskActivity(changed.map(taskId => ({ taskId, kind: 'EDITED' as const, actor, detail: { fields: ['sprintId'] } })))
  await notifyBoardsOfTasks(ids)
  triggerSnapshotPush()
  return ids
}

/** Refuses, as `planIntoSprint` would, a sprint a new task of this project could not be planned into. */
export async function refuseSprintFor(sprintId: string, projectId: string): Promise<void> {
  const sprint = await sprintOf(sprintId)
  if (sprint.projectId !== projectId) throw new HttpError(400, NOT_THE_SPRINTS_PROJECT)
  if (sprint.finishedAt) throw new HttpError(409, SPRINT_FINISHED)
}

/** Takes tasks out of their sprint, their state and column as they are. A finished sprint keeps its record. */
export async function takeOutOfSprint(projectId: string, taskIds: string[], actor: TaskActor = null): Promise<string[]> {
  const ids = [...new Set(taskIds)]
  if (ids.length === 0) return []
  const taken = await prisma.$transaction(async (tx) => {
    await lockSeries(tx, projectId)
    const found = await tx.task.findMany({ where: { id: { in: ids } }, select: { id: true, projectId: true, sprintId: true, sprint: { select: { finishedAt: true } } } })
    if (found.length !== ids.length || found.some(t => t.projectId !== projectId)) {
      throw new HttpError(400, "Every task is one of this project's. Nothing was changed.")
    }
    if (found.some(t => t.sprint?.finishedAt)) throw new HttpError(409, 'A task in a finished sprint stays in its record. Nothing was changed.')
    const inSprint = found.filter(t => t.sprintId !== null).map(t => t.id)
    await tx.task.updateMany({ where: { id: { in: inSprint } }, data: { sprintId: null } })
    return inSprint
  })
  await recordTaskActivity(taken.map(taskId => ({ taskId, kind: 'EDITED' as const, actor, detail: { fields: ['sprintId'] } })))
  await notifyBoardsOfTasks(taken)
  triggerSnapshotPush()
  return taken
}
