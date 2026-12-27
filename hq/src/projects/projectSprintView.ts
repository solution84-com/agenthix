/**
 * What the Sprints screen reads (spec D13, N7, the Sprints design): the sprint in progress, if any, and how it is
 * going by task state, what is at work now, each upcoming sprint with what is planned in it, the past sprints with what was done and
 * what moved on, and the series' length. Counts include archived tasks, so a past sprint's record does not shrink when
 * its done tasks are swept away. Access is the caller's to check; this only reads.
 */
import { waitsForPeople } from '../questions/waiting'
import { prisma } from 'wasp/server'
import { TASK_STATES, type ExecutionState, type TaskPointer, type TaskState } from '@agenthix/core'
import type { TasksReader } from './taskAccess'
import { parentsOf, type ParentPointers } from './planning/pointers'
import { boardCard, readCards, type BoardCard } from './boardCardService'
import { rowNeedsYou } from './boardViewRules'
import { seriesOf, sprintOf, type SprintRow } from './projectSprintService'
import { daysLeft, daysOverdue, seriesDays, seriesParts, sprintTitle, UPCOMING_SPRINTS_MAX } from './sprintSeries'

export type SprintSummary = SprintRow & {
  title: string
  status: 'current' | 'upcoming' | 'past'
  daysLeft: number
  /** Days since its last day while it is current and not finished (N7); 0 otherwise. */
  daysOverdue: number
  counts: Record<TaskState, number> & { total: number }
  /** What its tasks' runs are doing now: a line linking to the Workroom, not a count of the plan. Null to someone who doesn't see the work. */
  atWork: { running: number; needsYou: number; waiting: number } | null
  /** Tasks per agent in it ("Load"): a count of tasks, no estimates. Every agent of the project is listed, 0 included. */
  load: Array<{ agentId: string; name: string; count: number }>
  /** The parents its tasks have, with how many of its tasks each has. */
  parents: Array<{ parent: TaskPointer; count: number }>
}

export type ProjectSprints = {
  /** The series' length in days; null with no sprints. */
  lengthDays: number | null
  /** The sprint in progress; null while none is (after a finish, until someone starts the next). */
  current: SprintSummary | null
  /** The planned ones, the next first: the next is the one Start sprint starts. */
  upcoming: SprintSummary[]
  past: SprintSummary[]
  /** Whether another sprint can be planned ahead. */
  mayPlanAhead: boolean
}

type TaskFacts = { sprintId: string | null; state: TaskState; executionState: ExecutionState; runStateReason: string | null; assignedAgentId: string | null; parentId: string | null }

/** What a summary is drawn with: whether its reader sees the work, the project's agents (in the order they joined) and its tasks' parents, as that reader is shown them. */
type Names = { seesWork: boolean; mayChooseOwner: boolean; agents: Array<{ id: string; name: string }>; parents: ParentPointers }

function summary(s: SprintRow, status: SprintSummary['status'], tasks: TaskFacts[], now: Date, names: Names): SprintSummary {
  const counts = Object.fromEntries(TASK_STATES.map(st => [st, 0])) as Record<TaskState, number>
  const load = new Map<string, number>()
  const parents = new Map<string, number>()
  const atWork = { running: 0, needsYou: 0, waiting: 0 }
  for (const t of tasks) {
    counts[t.state]++
    if (t.assignedAgentId) load.set(t.assignedAgentId, (load.get(t.assignedAgentId) ?? 0) + 1)
    if (t.parentId) parents.set(t.parentId, (parents.get(t.parentId) ?? 0) + 1)
    if (t.executionState === 'RUNNING') atWork.running++
    else if (t.executionState === 'WAITING') atWork.waiting++
    else if (rowNeedsYou(t, names.mayChooseOwner)) atWork.needsYou++
  }
  return {
    ...s, title: sprintTitle(s), status,
    daysLeft: status === 'past' ? 0 : daysLeft(s, now),
    daysOverdue: status === 'current' ? daysOverdue(s, now) : 0,
    counts: { ...counts, total: tasks.length },
    atWork: names.seesWork ? atWork : null,
    load: [
      ...names.agents.map(a => ({ agentId: a.id, name: a.name, count: load.get(a.id) ?? 0 })),
      // An agent that has left the project still holds its tasks here.
      ...[...load].filter(([id]) => !names.agents.some(a => a.id === id)).map(([agentId, count]) => ({ agentId, name: 'An agent no longer here', count })),
    ],
    parents: [...parents].flatMap(([id, count]) => {
      const parent = names.parents.get(id)
      return parent ? [{ parent, count }] : []
    }),
  }
}

async function namesOf(projectId: string, tasks: TaskFacts[], reader: TasksReader): Promise<Names> {
  const [members, parents] = await Promise.all([
    prisma.projectAgent.findMany({ where: { projectId }, select: { agent: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } }),
    parentsOf(tasks, reader.userId),
  ])
  return {
    seesWork: reader.seesWork,
    mayChooseOwner: reader.mayChooseOwner === true,
    agents: members.map(m => m.agent),
    parents,
  }
}

export async function readProjectSprints(projectId: string, reader: TasksReader, now = new Date()): Promise<ProjectSprints> {
  const series = await seriesOf(prisma, projectId)
  const tasks = await prisma.task.findMany({
    where: { projectId, sprintId: { in: series.map(s => s.id) } },
    select: { sprintId: true, state: true, executionState: true, runStateReason: true, assignedAgentId: true, parentId: true },
  })
  const bySprint = new Map<string, TaskFacts[]>()
  for (const t of tasks) bySprint.set(t.sprintId!, [...(bySprint.get(t.sprintId!) ?? []), t])
  const parts = seriesParts(series)
  const names = await namesOf(projectId, tasks, reader)
  const of = (s: SprintRow, status: SprintSummary['status']) => summary(s, status, bySprint.get(s.id) ?? [], now, names)
  return {
    lengthDays: seriesDays(series),
    current: parts.current ? of(parts.current, 'current') : null,
    upcoming: parts.upcoming.map(s => of(s, 'upcoming')),
    past: parts.past.map(s => of(s, 'past')),
    mayPlanAhead: series.length > 0 && parts.upcoming.length < UPCOMING_SPRINTS_MAX,
  }
}

/** A sprint's tasks, past ones included, as cards in rank order; archived ones only when asked for. */
export async function readSprintTasks(sprintId: string, reader: TasksReader, includeArchived = false): Promise<BoardCard[]> {
  const sprint = await sprintOf(sprintId)
  const cards = await readCards({ projectId: sprint.projectId, sprintId, ...(includeArchived ? { archived: undefined } : {}) })
  const [parents, waits] = await Promise.all([parentsOf(cards, reader.userId), waitsForPeople(cards.map(c => c.id), reader.userId)])
  return cards.map(c => ({ ...boardCard(c, reader.seesWork, parents, reader.mayChooseOwner), ...(waits.has(c.id) ? { waitsFor: waits.get(c.id)! } : {}) }))
}
