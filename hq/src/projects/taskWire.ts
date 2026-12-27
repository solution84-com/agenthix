/**
 * A task, and a comment on one, as the client protocol declares them (`@agenthix/core/client`): built field by
 * field from hq's rows, so a column added to the database reaches no client until it is declared there.
 * `applicationData` stays in hq: the workforce review reads it through its own operation.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { Task, TaskComment } from 'wasp/entities'
import type {
  AgentRef, ProjectTaskListItem, RunWaitNote, TaskCommentView, TaskFields, TaskProjectRef, TaskState, TaskTypeKind,
  TaskTypeRef,
} from '@agenthix/core'
import { isBoardColour } from '@agenthix/core'
import { requireTaskReader } from './taskAccess'
import type { PersonRow } from '../server/identity/personSummary'
import { CONNECTED_AGENT_SELECT, connectedAgentOf } from './holder/view'
import { parentOf } from './planning/pointers'
import { milestoneShown, productsShown, shownPointers, type ShownPointers } from './planning/shownPointers'

/** Stored as JSON; anything but a list of words reads as none. */
export function labelsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((l): l is string => typeof l === 'string') : []
}

/** What a task row is read with for its wire fields: its type's kind, which says whether it is an epic. */
export const TASK_KIND_INCLUDE = { type: { select: { kind: true } } } as const

/** A task row with its type's kind; a task with no type yet is a task, never an epic. */
export type TaskWithKind = Task & { type: { kind: TaskTypeKind } | null }

export const isEpicTask = (t: { type: { kind: TaskTypeKind } | null }): boolean => t.type?.kind === 'EPIC'

/**
 * A task's fields, in the shape its reader is given: what its runs did, and where and how they work, only to who reads
 * the project's work (`seesWork`), and its parent and its milestone as they are shown them (`shown`,
 * planning/shownPointers.ts). `result` is the task's latest run's (runResults.ts `withLatestResults`); a row read without it
 * has none.
 */
export function taskFields(t: TaskWithKind & { result?: string | null }, seesWork: boolean, shown: ShownPointers): TaskFields {
  if (!seesWork) return plannedTaskFields(t, shown)
  return {
    id: t.id, title: t.title, description: t.description, projectId: t.projectId, number: t.number,
    sprintId: t.sprintId, modelChoice: t.modelChoice,
    assignedAgentId: t.assignedAgentId, priority: t.priority, labels: labelsOf(t.labels), archived: t.archived,
    doneAt: t.doneAt, runState: t.runState, runStateReason: t.runStateReason, runId: t.runId, result: t.result ?? null,
    lastWorkedAt: t.lastWorkedAt, runStartedBy: t.runStartedBy,
    runOnBehalfOfUserId: t.runOnBehalfOfUserId, queueDepth: t.queueDepth, onBehalfOfUserId: t.onBehalfOfUserId,
    queuedByUserId: t.queuedByUserId, queuedByAgentId: t.queuedByAgentId, queuedBySessionId: t.queuedBySessionId,
    scheduleAt: t.scheduleAt, scheduleNextDueAt: t.scheduleNextDueAt, scheduleSetByUserId: t.scheduleSetByUserId,
    scheduleSetByAgentId: t.scheduleSetByAgentId,
    planStart: t.planStart, planFinish: t.planFinish, parent: parentOf(t, shown.parents),
    ...milestoneShown(t.id, shown), ...productsShown(t.id, shown), createdAt: t.createdAt, updatedAt: t.updatedAt,
    // Its type, column and rank only once it has them.
    ...(t.typeId ? { typeId: t.typeId } : {}), ...(t.columnId ? { columnId: t.columnId } : {}),
    ...(t.rank ? { rank: t.rank } : {}), state: t.state, executionState: t.executionState,
  }
}

/**
 * A task to someone who sees the project's tasks and not its work (access.md A7, the first column): the plan, field by
 * field, so a field added to a task reaches them only once it is written here. What the client protocol has of every
 * task and they may not know is null, read from no row.
 */
function plannedTaskFields(t: TaskWithKind, shown: ShownPointers): TaskFields {
  return {
    id: t.id, title: t.title, description: t.description, projectId: t.projectId, number: t.number,
    sprintId: t.sprintId, assignedAgentId: t.assignedAgentId, priority: t.priority, labels: labelsOf(t.labels), archived: t.archived,
    doneAt: t.doneAt, onBehalfOfUserId: t.onBehalfOfUserId, planStart: t.planStart, planFinish: t.planFinish, parent: parentOf(t, shown.parents),
    ...milestoneShown(t.id, shown), ...productsShown(t.id, shown), createdAt: t.createdAt, updatedAt: t.updatedAt,
    ...(t.typeId ? { typeId: t.typeId } : {}), ...(t.columnId ? { columnId: t.columnId } : {}),
    ...(t.rank ? { rank: t.rank } : {}), state: t.state,
    runState: null, executionState: null, modelChoice: null, runStateReason: null, runId: null, result: null, lastWorkedAt: null, runStartedBy: null,
    runOnBehalfOfUserId: null, queueDepth: 0, queuedByUserId: null, queuedByAgentId: null, queuedBySessionId: null,
    scheduleAt: null, scheduleNextDueAt: null, scheduleSetByUserId: null, scheduleSetByAgentId: null,
  }
}

/** A task as it is now, to one person who sees it: what a change of theirs answers with. */
export async function taskNow(taskId: string, readerId: string): Promise<TaskFields> {
  const { seesWork } = await requireTaskReader(taskId, readerId)
  return taskFieldsFor(await prisma.task.findUniqueOrThrow({ where: { id: taskId }, include: TASK_KIND_INCLUDE }), seesWork, readerId)
}

/** `taskFields` of one row, what it points to read for `readerId`. */
export async function taskFieldsFor(t: TaskWithKind, seesWork: boolean, readerId: string): Promise<TaskFields> {
  return taskFields(t, seesWork, await shownPointers([t], readerId))
}

export function agentRef(a: AgentRef | null): AgentRef | null {
  return a ? { id: a.id, name: a.name, handle: a.handle } : null
}

/** What a task's text needs of its project beyond who it is: whether it is its person's Your space, and whose. */
export type TaskProjectFacts = TaskProjectRef & { personalSpace: boolean; personalOwnerId: string | null }

export function taskProjectFacts(p: TaskProjectFacts): TaskProjectFacts {
  return { ...taskProjectRef(p), personalSpace: p.personalSpace, personalOwnerId: p.personalOwnerId }
}

export function taskProjectRef(p: TaskProjectRef): TaskProjectRef {
  return { id: p.id, name: p.name, key: p.key }
}

/** The include every task list reads with: its agent, its type and its column. */
export const LISTED_TASK_INCLUDE = {
  assignedAgent: { select: { id: true, name: true, handle: true } }, assignedUser: CONNECTED_AGENT_SELECT.assignedUser,
  typeColumn: { select: { id: true, name: true, colour: true, state: true } },
  type: { select: { id: true, name: true, icon: true, kind: true } },
} as const

type ListedRow = Omit<Task, 'type'> & {
  type: TaskTypeRef | null
  result?: string | null
  assignedAgent: AgentRef | null
  assignedUser: PersonRow | null
  typeColumn?: { id: string; name: string; colour: string; state: TaskState } | null
  runWait: RunWaitNote | null
}

export function projectTaskListItem(t: ListedRow, seesWork: boolean, shown: ShownPointers): ProjectTaskListItem {
  const connected = connectedAgentOf(t, seesWork)
  return {
    ...taskFields(t, seesWork, shown), assignedAgent: agentRef(t.assignedAgent), runWait: seesWork ? t.runWait : null,
    ...(connected ? { connectedAgent: { userId: connected.userId, name: connected.name, via: connected.via, ...(connected.report ? { report: connected.report } : {}) } } : {}),
    ...(t.type ? { type: { id: t.type.id, name: t.type.name, icon: t.type.icon, kind: t.type.kind } } : {}),
    ...(t.typeColumn ? { typeColumn: { ...t.typeColumn, colour: isBoardColour(t.typeColumn.colour) ? t.typeColumn.colour : 'neutral' } } : {}),
  }
}

/** Someone with no row left to name them by. */
export const REMOVED_PERSON = 'A removed person'

/** Which comments someone who doesn't see the work reads: the open ones, a reply only under an open topic (records.md RM7a). */
export const OPEN_COMMENTS = { open: true, OR: [{ parentId: null }, { parent: { is: { open: true } } }] } as const satisfies Prisma.TaskCommentWhereInput

type CommentRow = TaskComment & { agent: AgentRef | null; mentions?: Array<{ userId: string }> }

/** `names`: whom it names, each by the name they go by now. */
export function taskCommentView(c: CommentRow, seesWork: boolean, names: ReadonlyMap<string, string> = new Map()): TaskCommentView {
  return {
    id: c.id, taskId: c.taskId, authorType: c.authorType, agentId: c.agentId, userId: c.userId,
    runId: seesWork ? c.runId : null, content: c.content, parentId: c.parentId, savedFromConversation: c.savedFromConversation,
    open: c.open, editedAt: c.editedAt, resolvedAt: c.resolvedAt, resolvedById: c.resolvedById, createdAt: c.createdAt,
    mentions: (c.mentions ?? []).map(({ userId }) => ({ userId, name: names.get(userId) ?? REMOVED_PERSON })),
    agent: agentRef(c.agent),
  }
}
