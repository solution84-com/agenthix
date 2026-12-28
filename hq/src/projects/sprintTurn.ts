/**
 * Starting and finishing a project's sprints (spec N7). Both are explicit, and finishing starts none: until someone
 * starts the next, no sprint is in progress, so a repeated finish finds none and is refused. No auth, no HTTP:
 * sprintOperations.ts checks who may.
 */
import { HttpError, prisma } from 'wasp/server'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { recordEvent } from '../events/record'
import { notifyBoardsOfTasks } from './boardNotify'
import { createNext, lockSeries, NO_SPRINTS, seriesOf, SPRINT_FINISHED, SPRINT_NOT_FOUND, SPRINT_SELECT, type SprintRow } from './projectSprintService'
import { seriesParts, sprintTitle } from './sprintSeries'
import { recordTaskActivity, type TaskActor } from './taskActivity'

export const NONE_IN_PROGRESS = 'No sprint is in progress. Nothing was changed.'
export const SPRINT_IN_PROGRESS = (title: string) => `${title} is in progress: finish it before starting another. Nothing was changed.`
export const NONE_PLANNED = 'No sprint is planned: plan the next one first. Nothing was changed.'
export const SPRINT_STARTED = 'That sprint has started already. Nothing was changed.'
export const SAY_WHERE_UNFINISHED = 'Say where the tasks not done go: "next" (the next sprint) or "none" (no sprint). Nothing was changed.'
/** The words `useFinishSprint` tells a sprint finished meanwhile by. */
export const FINISHED_ALREADY = (title: string) => `${title} is finished already: someone finished it while this page was open. Nothing more was changed.`

/**
 * Starts a planned sprint, by default the next one (the lowest-numbered planned), only while none is in progress. Its
 * dates stay as planned.
 */
export async function startProjectSprint(projectId: string, sprintId?: string, actor: TaskActor = null, now = new Date()): Promise<SprintRow> {
  const started = await prisma.$transaction(async (tx) => {
    await lockSeries(tx, projectId)
    const series = await seriesOf(tx, projectId)
    if (series.length === 0) throw new HttpError(409, NO_SPRINTS)
    const { current, upcoming } = seriesParts(series)
    const chosen = sprintId === undefined ? upcoming[0] : series.find(s => s.id === sprintId)
    if (sprintId !== undefined && !chosen) throw new HttpError(404, SPRINT_NOT_FOUND)
    if (chosen?.finishedAt) throw new HttpError(409, SPRINT_FINISHED)
    if (current) throw new HttpError(409, SPRINT_IN_PROGRESS(sprintTitle(current)))
    if (!chosen) throw new HttpError(409, NONE_PLANNED)
    if (chosen.startedAt) throw new HttpError(409, SPRINT_STARTED)
    const sprint = await tx.sprint.update({ where: { id: chosen.id }, data: { startedAt: now }, select: SPRINT_SELECT })
    await recordEvent(tx, projectId, { kind: 'SPRINT_STARTED', sprint, title: sprintTitle(sprint) }, actor)
    return sprint
  })
  triggerSnapshotPush()
  return started
}

export type UnfinishedGoTo = 'next' | 'none'

export function unfinishedGoTo(raw: unknown): UnfinishedGoTo | undefined {
  if (raw === undefined || raw === null) return undefined
  if (raw !== 'next' && raw !== 'none') throw new HttpError(400, SAY_WHERE_UNFINISHED)
  return raw
}

export type SprintFinish = {
  finished: SprintRow
  next: SprintRow
  /** The tasks not done, which left the finished sprint. */
  movedTaskIds: string[]
  unfinished: UnfinishedGoTo | null
}

/**
 * Finishes the project's sprint in progress. Its done tasks stay recorded in it; the rest move on to the next planned
 * sprint or are left in no sprint, as `unfinished` says. With nothing unfinished, it finishes at once. The next sprint
 * is planned now if none is. `shownId`: the sprint the person was looking at, so that someone who finishes it a moment
 * later never finishes one started since.
 */
export async function finishProjectSprint(projectId: string, unfinished: UnfinishedGoTo | undefined, actor: TaskActor = null, now = new Date(), shownId?: string): Promise<SprintFinish> {
  const result = await prisma.$transaction(async (tx) => {
    await lockSeries(tx, projectId)
    const series = await seriesOf(tx, projectId)
    if (series.length === 0) throw new HttpError(409, NO_SPRINTS)
    const { current, upcoming } = seriesParts(series)
    const shown = shownId === undefined ? undefined : series.find(s => s.id === shownId)
    if (shown?.finishedAt) throw new HttpError(409, FINISHED_ALREADY(sprintTitle(shown)))
    if (!current || (shownId !== undefined && shownId !== current.id)) throw new HttpError(409, NONE_IN_PROGRESS)
    const open = await tx.task.findMany({ where: { sprintId: current.id, state: { not: 'DONE' } }, select: { id: true } })
    if (open.length > 0 && !unfinished) throw new HttpError(400, SAY_WHERE_UNFINISHED)
    const movedOn = open.length > 0 && unfinished === 'next'
    const next = upcoming[0] ?? await createNext(tx, projectId, series)
    const ids = open.map(t => t.id)
    await tx.task.updateMany({ where: { id: { in: ids } }, data: { sprintId: movedOn ? next.id : null } })
    const finished = await tx.sprint.update({
      where: { id: current.id },
      data: { finishedAt: now, unfinishedCount: ids.length, unfinishedMovedOn: movedOn },
      select: SPRINT_SELECT,
    })
    await recordEvent(tx, projectId, { kind: 'SPRINT_FINISHED', sprint: finished, title: sprintTitle(finished) }, actor)
    return { finished, next, movedTaskIds: ids, unfinished: ids.length > 0 ? unfinished! : null }
  })
  await recordTaskActivity(result.movedTaskIds.map(taskId => ({ taskId, kind: 'EDITED' as const, actor, detail: { fields: ['sprintId'] } })))
  await notifyBoardsOfTasks(result.movedTaskIds)
  triggerSnapshotPush()
  return result
}
