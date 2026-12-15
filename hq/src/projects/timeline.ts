/**
 * The timeline (every screen reviewed spec §3, adr-0098): for a project and a
 * date range — the tasks with their plans, start times and the slices of work
 * their runs did; those with subtasks here, with their span; milestones and sprints,
 * which are the whole project's. A lane per task type (adr-0176: a task is on no
 * board): every task's lane is its own type's, with subtasks or without.
 * Backlog is not on it: it has no time yet, so each lane carries its Backlog count
 * instead.
 *
 * Runs are the site's, read the way the run feed reads them: one `run.listPage`
 * from the site holding the project's storage, starting at the range's end and
 * asking for the shown tasks' runs only, so a timeline costs one round trip,
 * never one per task, and the rest of the site's history cannot crowd it out.
 */
import { HttpError, prisma } from 'wasp/server'
import { RUN_TASK_IDS_MAX, type TaskPointer } from '@agenthix/core'
import type { TaskPriority, TaskRunState, TaskState, TaskTypeKind } from '@prisma/client'
import { requireTasksReader, type TasksReader } from './taskAccess'
import { parentOf, parentsOf } from './planning/pointers'
import { ensureBuiltInTaskTypes } from './taskTypes'
import { spanWithSubtasks } from './planSpan'
import { placeStorageOf } from './personalProject'
import { needsYou } from './needsYou'
import type { SprintView } from '@agenthix/core'
import { sprintView } from './boardReads'
import { inRange, knownRange, pageCursorAt, planOverlaps, runSlices, timelineRange, type Range, type RunSlice } from './timelineRange'
import { listRunsPage } from '../sessions/siteRuntimeStore'
import { resolveExecutionSiteId } from '../server/identity/capabilityService'
import { SiteUnreachableError } from '../storage/workspaceStore'
import { Logger } from '../server/utils/logger'

const logger = new Logger('Timeline')
/** The site's page ceiling: tasks with more runs than this in the range show their latest work and say the rest is missing. */
const RUN_PAGE = 1000

export type TimelineTask = {
  id: string
  key: string
  title: string
  type: { name: string; kind: TaskTypeKind } | null
  /** Its own type's lane, with subtasks or without. */
  laneId: string
  state: TaskState
  priority: TaskPriority
  /** Null to someone who doesn't see the project's work. */
  runState: TaskRunState | null
  needsYou: boolean
  assignedAgent: { id: string; name: string; handle: string } | null
  parent: TaskPointer | null
  /** Plan: the bar. */
  planStart: Date | null
  planFinish: Date | null
  /** Schedule: ▶ — its start time. */
  startAt: Date | null
}

/** A task with subtasks in this project: those in others are never on this timeline. */
export type TimelineParent = TimelineTask & {
  /** Its milestone, where that is one of this project's, which are all a timeline draws. */
  milestoneId: string | null
  /** Its own plan, else its subtasks' span; null when neither has dates. */
  span: { start: Date; finish: Date; fromTasks: boolean } | null
  taskIds: string[]
}

export type Timeline = {
  from: Date
  to: Date
  /** The range was cut to a window around today, because the dates known span more than a range may. */
  capped: boolean
  /** A lane per task type that has ever had a task here, in the project's order of types. */
  lanes: Array<{ id: string; name: string; kind: TaskTypeKind; backlogCount: number }>
  /** The project's one series, over every lane. */
  sprints: SprintView[]
  tasks: TimelineTask[]
  parents: TimelineParent[]
  milestones: Array<{ id: string; name: string; date: Date; taskIds: string[] }>
  /** `unavailable` says why runs are missing (the site could not be asked), so none is never read as no work. */
  runs: { slices: RunSlice[]; unavailable: string | null; truncated: boolean }
}

const TASK_SELECT = {
  id: true, number: true, title: true, typeId: true, state: true, priority: true,
  runState: true, runStateReason: true, assignedAgentId: true, parentId: true, milestoneId: true,
  planStart: true, planFinish: true, scheduleNextDueAt: true,
  assignedAgent: { select: { id: true, name: true, handle: true } },
  type: { select: { name: true, kind: true } },
} as const

export const getTimeline = async (
  { projectId, from, to }: { projectId: string; from?: string; to?: string },
  context: { user?: { id: string } | null },
): Promise<Timeline> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const reader = await requireTasksReader(projectId, context.user.id)
  const now = new Date()
  // Without a range the timeline covers everything known, for the chart to scroll across.
  const range = from && to ? { ...timelineRange(from, to), capped: false } : await knownProjectRange(projectId, reader.seesWork, now)
  return readTimeline(projectId, range, reader, now)
}

/** To someone who doesn't see the work, the dates of its plans alone: a start time or a run never widens it. */
async function knownProjectRange(projectId: string, seesWork: boolean, now: Date) {
  const [tasks, worked, sprints, milestones] = await Promise.all([
    prisma.task.aggregate({
      where: { projectId, archived: false },
      _min: { planStart: true, planFinish: true, scheduleNextDueAt: true },
      _max: { planStart: true, planFinish: true, scheduleNextDueAt: true },
    }),
    // The runs are the site's; a task that was worked is the nearest thing hq knows to when its runs began and ended.
    prisma.task.aggregate({
      where: { projectId, archived: false, lastWorkedAt: { not: null } },
      _min: { createdAt: true },
      _max: { lastWorkedAt: true },
    }),
    prisma.sprint.aggregate({
      where: { projectId },
      _min: { startDate: true },
      _max: { finishDate: true },
    }),
    prisma.milestone.aggregate({ where: { projectId }, _min: { date: true }, _max: { date: true } }),
  ])
  return knownRange([
    tasks._min.planStart, tasks._min.planFinish, tasks._max.planStart, tasks._max.planFinish,
    ...(seesWork ? [tasks._min.scheduleNextDueAt, tasks._max.scheduleNextDueAt, worked._min.createdAt, worked._max.lastWorkedAt] : []),
    sprints._min.startDate, sprints._max.finishDate,
    milestones._min.date, milestones._max.date,
  ], now)
}

/** To a reader who doesn't see the project's work it is the plans alone, with no runs or start times. */
export async function readTimeline(projectId: string, range: Range & { capped?: boolean }, reader: TasksReader, now: Date): Promise<Timeline> {
  const { seesWork } = reader
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { key: true, personalOwnerId: true, personalSpace: true } })
  const builtIn = await ensureBuiltInTaskTypes(projectId)
  const types = await prisma.taskType.findMany({
    where: { projectId },
    orderBy: { order: 'asc' },
    select: { id: true, name: true, kind: true, archivedAt: true },
  })
  const sprints = await prisma.sprint.findMany({
    where: { projectId, startDate: { lt: range.to }, finishDate: { gte: range.from } }, orderBy: { number: 'asc' },
  })
  const here = { projectId, archived: false }
  const alone = { ...here, subtasks: { none: here } }
  const [rows, backlog, everOfType, parentRows, milestones] = await Promise.all([
    prisma.task.findMany({ where: { ...alone, state: { not: 'BACKLOG' } }, select: TASK_SELECT }),
    prisma.task.groupBy({ by: ['typeId'], where: { ...alone, state: 'BACKLOG' }, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['typeId'], where: { projectId } }),
    prisma.task.findMany({
      where: { ...here, subtasks: { some: here } },
      select: { ...TASK_SELECT, milestone: { select: { projectId: true } }, subtasks: { where: here, select: { id: true, planStart: true, planFinish: true } } },
    }),
    prisma.milestone.findMany({ where: { projectId, date: { gte: range.from, lt: range.to } }, orderBy: { date: 'asc' }, include: { tasks: { where: { projectId }, select: { id: true } } } }),
  ])
  // A task written before its type was is a Task.
  const laneOf = (typeId: string | null): string => typeId ?? builtIn.TASK

  const runs = seesWork
    ? await readRunSlices(placeStorageOf({ id: projectId, ...project }), new Set([...rows, ...parentRows].map(t => t.id)), range, now)
    : { slices: [], unavailable: null, truncated: false }
  const worked = new Set(runs.slices.map(s => s.taskId))
  const key = (n: number) => `${project.key}-${n}`
  const shape = (t: (typeof rows)[number]) => ({
    id: t.id, key: key(t.number), title: t.title, type: t.type, laneId: laneOf(t.typeId), state: t.state, priority: t.priority,
    parent: parentOf(t, pointers), runState: seesWork ? t.runState : null, needsYou: seesWork && needsYou(t), assignedAgent: t.assignedAgent,
    planStart: t.planStart, planFinish: t.planFinish, startAt: seesWork ? t.scheduleNextDueAt : null,
  })
  const pointers = await parentsOf([...rows, ...parentRows], reader.userId)
  const tasks = rows
    .filter(t => planOverlaps(t.planStart, t.planFinish, range) || (seesWork && inRange(t.scheduleNextDueAt, range)) || worked.has(t.id))
    .map(shape)

  const parents = parentRows
    .map(p => ({ ...shape(p), milestoneId: p.milestone?.projectId === projectId ? p.milestoneId : null, span: spanWithSubtasks(p, p.subtasks), taskIds: p.subtasks.map(t => t.id) }))
    .filter(p => worked.has(p.id) || (p.startAt !== null && inRange(p.startAt, range)) || (p.span !== null && planOverlaps(p.span.start, p.span.finish, range)))

  const backlogOf = new Map(backlog.map(b => [laneOf(b.typeId), b._count._all]))
  const used = new Set(everOfType.map(t => laneOf(t.typeId)))
  // An archived type has a lane only while something of it is drawn.
  const drawn = new Set([...tasks, ...parents].map(t => t.laneId))
  return {
    from: range.from,
    to: range.to,
    capped: range.capped ?? false,
    lanes: types.filter(t => (t.archivedAt ? drawn : used).has(t.id)).map(t => ({ id: t.id, name: t.name, kind: t.kind, backlogCount: backlogOf.get(t.id) ?? 0 })),
    sprints: sprints.map(s => sprintView(s, now)),
    tasks,
    parents,
    milestones: milestones.flatMap(m => m.date === null ? [] : [{ id: m.id, name: m.name, date: m.date, taskIds: m.tasks.map(t => t.id) }]),
    runs,
  }
}

async function readRunSlices(owner: { ownerType: 'project' | 'user'; ownerId: string }, taskIds: Set<string>, range: Range, now: Date): Promise<Timeline['runs']> {
  if (taskIds.size === 0) return { slices: [], unavailable: null, truncated: false }
  try {
    const siteId = await resolveExecutionSiteId(owner)
    // A site that does not know `taskIds` (below 16.1) refuses the field: ask it the old way, for everyone's runs.
    const ids = [...taskIds].slice(0, RUN_TASK_IDS_MAX)
    const page = await listRunsPage(siteId, { limit: RUN_PAGE, before: pageCursorAt(range.to), taskIds: ids })
    const oldest = page.runs.at(-1)
    const truncated = page.nextBefore !== null && !!oldest && new Date(oldest.startedAt ?? oldest.createdAt) > range.from
    return { slices: runSlices(page.runs, taskIds, range, now), unavailable: null, truncated: truncated || ids.length < taskIds.size }
  } catch (err) {
    logger.warn(`timeline runs: ${err instanceof Error ? err.message : String(err)}`)
    const unavailable = err instanceof SiteUnreachableError || err instanceof HttpError ? err.message : 'The runs could not be read from the Execution Site'
    return { slices: [], unavailable, truncated: false }
  }
}
