/**
 * The two task lists (spec T1–T5, Y1): a project's Tasks (`getTaskList`) and Your tasks (`getMyTaskList`), each one
 * query with its filters, order, scorecard counts and paging. A list holds what is open and what was done in the
 * last 30 days; with Archived, the archived tasks instead. Your tasks is the person's planned work: the tasks they
 * own (ADR-0095), in every project whose tasks they see. What needs the person is in Runs.
 */
import { CONNECTED_AGENT_SELECT, connectedAgentOf } from '../holder/view'
import { waitsForPeople } from '../../questions/waiting'
import { HttpError, prisma } from 'wasp/server'
import type { GetTaskList, GetMyTaskList } from 'wasp/server/operations'
import type { Prisma } from '@prisma/client'
import { TASK_STATE_LABELS, TASK_STATES, type ExecutionState, type TaskTypeKind } from '@agenthix/core'
import { peopleByIds } from '../../server/identity/people'
import type { PersonSummary } from '../../server/identity/personSummary'
import { projectsWithWork } from '../membership'
import { requireSeesTasks } from '../taskAccess'
import { yourTasksFilter } from '../yourTasks'
import { operationalIn, progressOfEach } from '../planning/planRead'
import { parentOf, parentsOf, type ParentPointers } from '../planning/pointers'
import { withDisplayReasons } from '../taskReasonDisplay'
import { DONE_WINDOW_MS } from '../myTasksQueries'
import { parseTaskListArgs, statusOf, type ProjectTaskListArgs, type TaskListArgs } from './taskListArgs'
import { isLate } from './taskListRules'
import { pageOf, type ListedRow } from './taskListPage'
import type { TaskListFieldOption, TaskListOption, TaskListPageWire, TaskListRowWire } from './taskListWire'

const SELECT = {
  id: true, number: true, title: true, priority: true, executionState: true, runState: true,
  runStateReason: true, rank: true, parentId: true, sprintId: true, projectId: true, assignedAgentId: true, onBehalfOfUserId: true,
  planFinish: true, createdAt: true, updatedAt: true,
  type: { select: { name: true, icon: true, kind: true } },
  typeColumn: { select: { id: true, name: true } },
  assignedAgent: { select: { id: true, name: true, handle: true } }, assignedConnectionId: true, ...CONNECTED_AGENT_SELECT,
  sprint: { select: { id: true, number: true, name: true } },
  project: { select: { id: true, key: true, name: true } },
  fieldValues: { select: { fieldId: true, optionId: true, option: { select: { name: true } } } },
} satisfies Prisma.TaskSelect

type Row = Prisma.TaskGetPayload<{ select: typeof SELECT }>
type Listed = ListedRow & { row: Row }

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The reader's day, as the browser says it; else the server's, in UTC. Only Late reads it. */
function todayOf(raw: unknown): string {
  const given = (raw as { today?: unknown } | null)?.today
  return typeof given === 'string' && DAY.test(given) ? given : new Date().toISOString().slice(0, 10)
}

export const getTaskList: GetTaskList<ProjectTaskListArgs & { today?: string }, TaskListPageWire> = async (raw, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const projectId = (raw as { projectId?: unknown } | null)?.projectId
  if (typeof projectId !== 'string' || !projectId) throw new HttpError(400, 'projectId is required. Nothing was changed.')
  const args = parseTaskListArgs(raw)
  await requireSeesTasks(projectId, context.user.id)
  return readTaskList({ projectId }, args, todayOf(raw), projectId, context.user.id)
}

export const getMyTaskList: GetMyTaskList<(TaskListArgs & { today?: string }) | void, TaskListPageWire> = async (raw, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const args = parseTaskListArgs(raw)
  const me = context.user.id
  return readTaskList(yourTasksFilter(me), args, todayOf(raw), null, me)
}

const dayOf = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const sprintName = (s: { number: number; name: string | null }) => s.name || `Sprint ${s.number}`

/** A task written before its type was is a Task. */
function typeOf(row: Row): { name: string; icon: string; kind: TaskTypeKind } {
  if (row.type) return { name: row.type.name, icon: row.type.icon, kind: row.type.kind }
  return { name: 'Task', icon: 'task', kind: 'TASK' }
}

/** `projectId` is the project a project's list is of: only then are its custom fields read. */
async function readTaskList(scope: Prisma.TaskWhereInput, args: TaskListArgs, today: string, projectId: string | null, readerId: string): Promise<TaskListPageWire> {
  const since = new Date(Date.now() - DONE_WINDOW_MS)
  const where: Prisma.TaskWhereInput = args.archived
    ? { AND: [scope], archived: true }
    : { AND: [scope], archived: false, OR: [{ state: { not: 'DONE' } }, { doneAt: { gte: since } }] }
  const rows = await prisma.task.findMany({ where, select: SELECT })

  const operational = args.operational ? new Set(await operationalIn([...new Set(rows.map(r => r.projectId))])) : null
  const listed = rows.map(row => ({ ...listedOf(row), ...(operational ? { operational: operational.has(row.id) } : {}) }))
  const [parents, owners] = await Promise.all([parentsOf(rows, readerId), peopleByIds(rows.map(r => r.onBehalfOfUserId))])
  const page = pageOf(listed, args, today, projectId ? 'rank' : 'due')
  // Nothing above reads what an agent is doing, so no filter, count or order tells of it (D9).
  const withWork = await projectsWithWork(page.rows.map(r => r.projectId), readerId)
  const ids = page.rows.map(r => r.id)
  const [pageRows, progress, waits] = await Promise.all([withDisplayReasons(page.rows.map(r => r.row)), progressOfEach(ids, readerId), waitsForPeople(ids, readerId)])

  return {
    rows: pageRows.map((row, i) => ({ ...rowWire(row, page.rows[i], today, progress.get(row.id) ?? null, withWork.has(row.projectId), parents, owners), waitsFor: waits.get(row.id) ?? null })),
    hasMore: page.hasMore,
    total: listed.length,
    counts: page.counts,
    options: { ...optionsOf(listed, parents), owners: projectId ? ownersOf(owners) : [], fields: projectId ? await fieldsOf(projectId) : [] },
  }
}

function listedOf(row: Row): Listed {
  const type = typeOf(row)
  return {
    row, id: row.id, title: row.title, number: row.number, projectId: row.projectId, projectKey: row.project.key,
    typeName: type.name, columnName: row.typeColumn?.name ?? TASK_STATE_LABELS[row.state],
    state: row.state, due: dayOf(row.planFinish), agentId: row.assignedAgentId, connectionId: row.assignedConnectionId, parentId: row.parentId, sprintId: row.sprintId, ownerUserId: row.onBehalfOfUserId,
    optionIds: row.fieldValues.map(v => v.optionId), priority: row.priority, rank: row.rank,
    updatedAt: row.updatedAt, createdAt: row.createdAt,
  }
}

const RING_DETAIL = new Set<ExecutionState>(['NEEDS_YOU', 'FAILED', 'WAITING'])

function rowWire(row: Row, listed: Listed, today: string, progress: TaskListRowWire['progress'], seesWork: boolean, parents: ParentPointers, owners: Owners): Omit<TaskListRowWire, 'waitsFor'> {
  const type = typeOf(row)
  return {
    id: row.id, key: `${row.project.key}-${row.number}`, number: row.number, title: row.title, priority: row.priority,
    state: row.state, executionState: seesWork ? row.executionState : null, type,
    column: { id: row.typeColumn?.id ?? null, name: listed.columnName },
    project: row.project, owner: { userId: row.onBehalfOfUserId, name: owners.get(row.onBehalfOfUserId)!.name }, agent: row.assignedAgent, connectedAgent: connectedAgentOf(row, seesWork),
    runDetail: seesWork && RING_DETAIL.has(row.executionState) ? row.runStateReason : null,
    parent: parentOf(row, parents), sprint: row.sprint ? { id: row.sprint.id, name: sprintName(row.sprint) } : null,
    due: listed.due, late: isLate(listed, today),
    fields: Object.fromEntries(row.fieldValues.map(v => [v.fieldId, { optionId: v.optionId, name: v.option.name }])),
    updatedAt: row.updatedAt.toISOString(), createdAt: row.createdAt.toISOString(),
    progress,
  }
}

/** A project's single-select fields, with their options, in their order: the Fields menu and the field filter. */
async function fieldsOf(projectId: string): Promise<TaskListFieldOption[]> {
  const fields = await prisma.customField.findMany({
    where: { projectId, archivedAt: null }, orderBy: [{ order: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, options: { select: { id: true, name: true }, orderBy: { order: 'asc' } } },
  })
  return fields
}

const byName = (a: TaskListOption, b: TaskListOption) => a.name.localeCompare(b.name)
function distinct(pairs: [string, string][]): TaskListOption[] {
  return [...new Map(pairs)].map(([id, name]) => ({ id, name })).sort(byName)
}
const named = (names: string[]) => distinct(names.map(n => [n, n]))

type Owners = ReadonlyMap<string, PersonSummary>

/** The rows' owners; two of one name are told apart by their handles. */
function ownersOf(owners: Owners): TaskListOption[] {
  const people = [...owners.values()]
  return people.map(p => ({ id: p.userId, name: p.handle && people.some(o => o !== p && o.name === p.name) ? `${p.name} (@${p.handle})` : p.name })).sort(byName)
}

/** Every status the rows have, under the states in their order. */
function statusesOf(listed: Listed[]): TaskListPageWire['options']['statuses'] {
  return TASK_STATES.flatMap(state => named(listed.filter(r => r.state === state).map(r => r.columnName)).map(o => ({ id: statusOf(state, o.name), name: o.name, state })))
}

/** Types made to have subtasks, offered as a parent before they have any. */
const MAY_HAVE_SUBTASKS = new Set<TaskTypeKind>(['EPIC', 'INITIATIVE'])

function parentsToOffer(listed: Listed[], parents: ParentPointers): TaskListPageWire['options']['parents'] {
  const made = listed.filter(r => MAY_HAVE_SUBTASKS.has(typeOf(r.row).kind)).map(r => ({ id: r.id, name: r.title, key: `${r.projectKey}-${r.number}` }))
  const had = [...parents.values()].flatMap(p => (p.id && p.key ? [{ id: p.id, name: p.name, key: p.key }] : []))
  return [...new Map([...made, ...had].map(p => [p.id, p])).values()].sort(byName)
}

/** What each filter offers: the values the list's rows hold, before any filter. */
function optionsOf(listed: Listed[], parents: ParentPointers): Omit<TaskListPageWire['options'], 'fields' | 'owners'> {
  return {
    types: named(listed.map(r => r.typeName)),
    statuses: statusesOf(listed),
    parents: parentsToOffer(listed, parents),
    sprints: distinct(listed.flatMap(r => (r.row.sprint ? [[r.row.sprint.id, sprintName(r.row.sprint)] as [string, string]] : []))),
    agents: distinct(listed.flatMap(({ row }) => {
      const connected = connectedAgentOf(row, false)
      return row.assignedAgent ? [[row.assignedAgent.id, row.assignedAgent.name] as [string, string]]
        : connected && row.assignedConnectionId ? [[row.assignedConnectionId, `${connected.via}, for ${connected.name}`] as [string, string]] : []
    })),
    projects: distinct(listed.map(r => [r.projectId, r.row.project.name] as [string, string])),
  }
}
