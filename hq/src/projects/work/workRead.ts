/**
 * Now, Next and the counts over some projects (Home and Questions spec, H1 to H15): Home reads them over all of the person's, a
 * project's Overview over its own. Tasks are told to whoever sees them; what their runs do, and what they wait for,
 * only where the reader sees the work (adr-0231), so none of it is even asked about elsewhere.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'
import { isAnswerWait } from '../../agents/taskExecutionReasons'
import { waitsForPeople } from '../../questions/waiting'
import { peopleByIds } from '../../server/identity/people'
import { connectedAgentOf, connectedStateOf, CONNECTED_AGENT_SELECT } from '../holder/view'
import { dayOf } from '../planning/planCards'
import { readPlanOf } from '../planning/planRead'
import { progressOf, riskOf, type Sees } from '../planning/progress'
import { waitsOnItsSite } from '../workroom/workroomRules'
import { askedByItsAgent, type WorkProject } from './needs'
import { addDays, daysBetween, inNowOrder, QUIET_DAYS, sundayOf } from './workOrder'
import type { WorkCounts, WorkList, WorkRow } from './workTypes'

/** How many rows are sent of each list; the rest are in Tasks. */
export const NOW_ROWS = 200
export const NEXT_ROWS = 60

/** `since`: when the reader's day began, for what was done today. */
export type Day = { today: string; since: Date }
/** The reader's look: `sees` every project whose tasks they see, `work` those of `projects` whose work they do. */
export type WorkReader = { me: string; sees: Sees; projects: readonly WorkProject[]; work: Sees }

const SELECT = {
  id: true, number: true, title: true, projectId: true, parentId: true, sprintId: true, planFinish: true, runState: true, runStateReason: true,
  onBehalfOfUserId: true, runOnBehalfOfUserId: true, createdAt: true, lastWorkedAt: true, assignedAgent: { select: { id: true, name: true, handle: true, avatarUrl: true } },
  assignedUserId: true, assignedConnectionId: true, ...CONNECTED_AGENT_SELECT,
} as const satisfies Prisma.TaskSelect
type Row = Prisma.TaskGetPayload<{ select: typeof SELECT }>

const dayStart = (day: string) => new Date(`${day}T00:00:00Z`)

/**
 * At work whatever state the task is in: a run going or in line here, or one a connected agent last said it works on. One
 * gone quiet stays, saying when it was last heard from: it may still be at it, and nobody would look for it elsewhere.
 */
const atWork = (work: Sees): Prisma.TaskWhereInput => ({
  projectId: { in: [...work] }, state: { not: 'DONE' },
  OR: [
    { runState: 'RUN_ACTIVE' }, { runState: 'RUN_QUEUED', assignedAgentId: { not: null } },
    { reportedState: 'RUNNING', assignedConnectionId: { not: null } },
  ],
})

const inNow = (r: WorkReader, day: Day): Prisma.TaskWhereInput => ({
  projectId: { in: r.projects.map(p => p.id) }, archived: false,
  OR: [{ state: 'IN_PROGRESS' }, { state: 'DONE', doneAt: { gte: day.since } }, atWork(r.work)],
})
/** `atWork` turned round field by field: a plain NOT would lose a task whose connected agent has said nothing, since its report is null. */
const notAtWork = (work: Sees): Prisma.TaskWhereInput => ({
  OR: [{ projectId: { notIn: [...work] } }, {
    runState: { not: 'RUN_ACTIVE' },
    AND: [
      { OR: [{ runState: { not: 'RUN_QUEUED' } }, { assignedAgentId: null }] },
      { OR: [{ reportedState: null }, { reportedState: { not: 'RUNNING' } }, { assignedConnectionId: null }] },
    ],
  }],
})
const toDo = (r: WorkReader): Prisma.TaskWhereInput => ({
  projectId: { in: r.projects.map(p => p.id) }, archived: false, state: 'TODO', AND: [notAtWork(r.work)],
})

/** When each last had anything happen to it: a line in its Activity, a comment, a question, a report or a session. */
async function lastTouched(rows: readonly Row[]): Promise<Map<string, Date>> {
  const taskId = { in: rows.map(r => r.id) }
  const [activity, comments, asked, settled] = await Promise.all([
    prisma.taskActivity.groupBy({ by: ['taskId'], where: { taskId }, _max: { createdAt: true } }),
    prisma.taskComment.groupBy({ by: ['taskId'], where: { taskId }, _max: { createdAt: true } }),
    prisma.question.groupBy({ by: ['taskId'], where: { taskId }, _max: { createdAt: true } }),
    prisma.question.groupBy({ by: ['taskId'], where: { taskId }, _max: { settledAt: true } }),
  ])
  const last = new Map(rows.map(r => [r.id, Math.max(r.createdAt.getTime(), r.reportedAt?.getTime() ?? 0, r.lastWorkedAt?.getTime() ?? 0)]))
  const seen = (id: string | null, at: Date | null) => { if (id && at) last.set(id, Math.max(last.get(id)!, at.getTime())) }
  for (const g of [...activity, ...comments, ...asked]) seen(g.taskId, g._max.createdAt)
  for (const g of settled) seen(g.taskId, g._max.settledAt)
  return new Map([...last].map(([id, at]) => [id, new Date(at)]))
}

function doingOf(t: Row, asked: ReadonlySet<string>, now: Date): WorkRow['doing'] {
  if (t.state === 'DONE') return null
  if (t.runState === 'RUN_ACTIVE') return waitsOnItsSite(t) ? 'waiting' : 'running'
  if (t.runState === 'RUN_QUEUED') return t.assignedAgent ? 'waiting' : 'needsYou'
  if (t.runState === 'RUN_FAILED') return 'failed'
  // A person's answer is said by whom it waits for; another agent's by itself.
  if (t.runState === 'RUN_BLOCKED') return isAnswerWait(t.runStateReason) ? 'waiting' : 'needsYou'
  // What it needs may be its question: said by whom it waits for, and by nothing once that is settled.
  const said = connectedStateOf(t, now)
  return said === 'RUNNING' ? 'running' : said === 'NEEDS_YOU' && !asked.has(t.id) ? 'needsYou' : null
}

async function rowsOf(tasks: readonly Row[], r: WorkReader, day: Day, sprints: ReadonlyMap<string, string>, now: Date): Promise<WorkRow[]> {
  const worked = tasks.filter(t => r.work.has(t.projectId))
  const [plan, waits, touched, asked, people] = await Promise.all([
    readPlanOf(tasks.map(t => t.id)), waitsForPeople(tasks.map(t => t.id), r.me), lastTouched(worked), askedByItsAgent(worked), peopleByIds([...new Set(tasks.flatMap(t => [t.onBehalfOfUserId, t.runOnBehalfOfUserId ?? t.onBehalfOfUserId]))]),
  ])
  const projects = new Map(r.projects.map(p => [p.id, p])), listed = new Set(tasks.map(t => t.id))
  return tasks.map((t): WorkRow => {
    const project = projects.get(t.projectId)!, seesWork = r.work.has(t.projectId)
    const due = dayOf(t.planFinish), open = t.state !== 'DONE'
    const doing = seesWork ? doingOf(t, asked, now) : null, waitsFor = open ? waits.get(t.id) ?? null : null
    const connected = connectedAgentOf(t, seesWork), report = connected?.report ?? null
    // What a connected agent needs is its own person's to give.
    const theirs = connected?.userId ?? (seesWork ? t.runOnBehalfOfUserId ?? t.onBehalfOfUserId : t.onBehalfOfUserId)
    const quiet = seesWork && t.state === 'IN_PROGRESS' && doing === null && waitsFor === null ? Math.floor((now.getTime() - touched.get(t.id)!.getTime()) / 86_400_000) : 0
    const count = progressOf(plan, t.id), sprint = sprints.get(t.projectId)
    return {
      id: t.id, key: `${project.key}-${t.number}`, title: t.title, project,
      // Only to nest it: a parent that isn't listed may be one the reader can't see.
      parentId: t.parentId && listed.has(t.parentId) ? t.parentId : null, state: t.state,
      due, lateDays: open && due !== null && due < day.today ? daysBetween(due, day.today) : 0, atRisk: open ? riskOf(plan, t.id, r.sees) : null,
      owner: { you: t.onBehalfOfUserId === r.me, userId: t.onBehalfOfUserId, name: people.get(t.onBehalfOfUserId)?.name ?? 'Someone', avatarUrl: people.get(t.onBehalfOfUserId)?.avatarUrl ?? null },
      agent: t.assignedAgent, connected, doing, lastHeard: report?.state === 'RUNNING' && doing === null ? report : null,
      mine: theirs === r.me, whose: connected?.name ?? people.get(theirs)?.name ?? 'Someone', waitsFor,
      subtasks: count.total > 0 ? count : null, quietDays: quiet >= QUIET_DAYS ? quiet : null,
      notInSprint: open && sprint !== undefined && t.sprintId !== sprint, beneath: [],
    }
  })
}

export type Work = { now: WorkList; next: WorkList; counts: WorkCounts }

/**
 * `undated`: the To do tasks with no date that follow in Next, on a project's Overview: with a sprint running its own,
 * in the project's order, and without one the project's by priority. Home lists only dated ones (H12 to H14).
 */
export async function readWork(r: WorkReader, day: Day, options: { undated?: boolean; now?: Date } = {}): Promise<Work> {
  const now = options.now ?? new Date()
  const running = await prisma.sprint.findMany({
    where: { projectId: { in: r.projects.map(p => p.id) }, startedAt: { not: null }, finishedAt: null }, select: { id: true, projectId: true },
  })
  // Home never mentions sprints (H13).
  const sprints = new Map(options.undated ? running.map(s => [s.projectId, s.id]) : [])
  const now_ = inNow(r, day), todo = toDo(r)
  const undated: Prisma.TaskWhereInput = { AND: [todo, { planFinish: null }, ...(running.length > 0 ? [{ sprintId: { in: running.map(s => s.id) } }] : [])] }
  const dated: Prisma.TaskWhereInput = { AND: [todo, { planFinish: { not: null } }] }
  const late: Prisma.TaskWhereInput = { projectId: { in: r.projects.map(p => p.id) }, archived: false, state: { in: ['TODO', 'IN_PROGRESS'] }, planFinish: { lt: dayStart(day.today) } }
  const week = { gte: dayStart(day.today), lte: dayStart(sundayOf(day.today)) }
  const [atNow, atNext, withoutDate, nowTotal, datedTotal, undatedTotal, lateOnes, dueThisWeek, dueToday] = await Promise.all([
    prisma.task.findMany({ where: now_, orderBy: [{ planFinish: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], take: NOW_ROWS, select: SELECT }),
    prisma.task.findMany({ where: dated, orderBy: [{ planFinish: 'asc' }, { createdAt: 'asc' }], take: NEXT_ROWS, select: SELECT }),
    options.undated ? prisma.task.findMany({
      where: undated, orderBy: running.length > 0 ? [{ rank: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] : [{ priority: 'desc' }, { rank: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: NEXT_ROWS, select: SELECT,
    }) : [],
    prisma.task.count({ where: now_ }), prisma.task.count({ where: dated }), options.undated ? prisma.task.count({ where: undated }) : 0,
    prisma.task.aggregate({ where: late, _count: { _all: true }, _min: { planFinish: true } }),
    prisma.task.count({ where: { AND: [todo, { planFinish: week }] } }), prisma.task.count({ where: { AND: [todo, { planFinish: dayStart(day.today) }] } }),
  ])
  const all = await rowsOf([...atNow, ...atNext, ...withoutDate], r, day, sprints, now)
  const nowRows = all.slice(0, atNow.length), next = all.slice(atNow.length)
  return {
    now: { rows: inNowOrder(nowRows), more: nowTotal - atNow.length },
    next: { rows: next, more: datedTotal + undatedTotal - next.length },
    counts: {
      running: nowRows.filter(t => t.doing === 'running').length, waiting: nowRows.filter(t => t.doing === 'waiting').length,
      late: lateOnes._count._all, latestBy: lateOnes._min.planFinish ? daysBetween(dayOf(lateOnes._min.planFinish)!, day.today) : 0,
      dueThisWeek, dueToday,
    },
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The reader's day as their browser says it: the date, and when it began. Without them, or with a wrong one, the server's, in UTC. */
export function dayFrom(args: { today?: unknown; since?: unknown } | undefined, now = new Date()): Day {
  const today = typeof args?.today === 'string' && DAY.test(args.today) && !Number.isNaN(Date.parse(args.today)) ? args.today : dayOf(now)!
  const since = typeof args?.since === 'string' ? new Date(args.since) : null
  // A day begins within 14 hours of its date's own midnight in UTC, wherever it is.
  const near = since !== null && since >= dayStart(addDays(today, -1)) && since <= dayStart(addDays(today, 1))
  return { today, since: near ? since : dayStart(today) }
}
