/**
 * A task list as hq answers it (spec T1–T5, Y1): one page of rows, the scorecards' counts and what each filter
 * offers. hq's `getTaskList` and `getMyTaskList` answer exactly this shape.
 */
import type { ExecutionState, TaskState } from '@agenthix/core'
import type { ConnectedAgent } from './connectedAgent'
import type { TaskWaitsFor } from './waitsFor'
import type { TaskTypePillKind } from './TaskTypePill'

/** A scorecard: a task state, Late or No agent; All is no card. Never a run state (D9). */
export type TaskListCard = 'backlog' | 'todo' | 'inProgress' | 'done' | 'late' | 'noAgent'
export type TaskListSort = 'rank' | 'priority' | 'due' | 'updated' | 'newest'

export type TaskListRow = {
  id: string
  key: string
  number: number
  title: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH'
  state: TaskState
  /** What its agent is doing with it now (D2): its avatar's ring. */
  executionState: ExecutionState | null
  type: { name: string; icon: string; kind: TaskTypePillKind }
  /** Its status, by name only (never the task state beside it). */
  column: { id: string | null; name: string }
  project: { id: string; key: string; name: string }
  /** Whose task it is. */
  owner?: { userId: string; name: string }
  agent: { id: string; name: string; handle: string } | null
  /** Who it is assigned to when that is no agent. */
  connectedAgent?: ConnectedAgent | null
  /** Why its run waits or stops, as stored: the ring's words after its state. */
  runDetail: string | null
  /** Whom it waits for an answer from; null or absent for nobody. */
  waitsFor?: TaskWaitsFor | null
  /** The task it is a subtask of: its id and key only where the reader can open it. */
  parent: { id?: string; key?: string; name: string } | null
  sprint: { id: string; name: string } | null
  /** `YYYY-MM-DD`. */
  due: string | null
  late: boolean
  /** Its value in each custom field, by the field's id. */
  fields: Record<string, { optionId: string; name: string }>
  updatedAt: string
  createdAt: string
  /** Everything beneath it, where there is anything: how many are done, of how many. */
  progress: { done: number; total: number } | null
}

export type TaskListCounts = { all: number } & Record<TaskListCard, number>

export type TaskListOption = { id: string; name: string }
export type TaskListFieldOption = TaskListOption & { options: TaskListOption[] }

export type TaskListPageData = {
  rows: TaskListRow[]
  hasMore: boolean
  /** Every task the list holds, before its search, filters and scorecard. */
  total?: number
  counts: TaskListCounts
  options: {
    /** Types are named, so their id is their name. */
    types: TaskListOption[]
    /** Each type's statuses, in the states' order. */
    statuses: (TaskListOption & { state: TaskState })[]
    /** The parents the list's tasks have, of those the reader can open. */
    parents: (TaskListOption & { key?: string })[]
    sprints: TaskListOption[]
    /** Whose tasks the list holds; a project's Tasks only. */
    owners?: TaskListOption[]
    agents: TaskListOption[]
    projects: TaskListOption[]
    fields: TaskListFieldOption[]
  }
}

/** The filters a list has in use; an absent one filters nothing. */
export type TaskListFilters = {
  type?: string
  /** One of `options.statuses`, by its id. */
  status?: string
  parentId?: string
  /** The parent's name, for its chip: any task may be searched for, so the list's own choices need not hold it. */
  parentName?: string
  /** The chosen owner's name, for the filter's chip once none of the list's tasks is theirs. */
  ownerName?: string
  sprintId?: string
  ownerUserId?: string
  agentId?: string
  priority?: 'LOW' | 'MEDIUM' | 'HIGH'
  /** One custom field's option. */
  optionId?: string
  projectId?: string
  /** Operational tasks only, by themselves or from what they are under. */
  operational?: boolean
  archived?: boolean
}

/** Which list: a project's Tasks, or Your tasks across every project. */
export type TaskListKind = 'project' | 'mine'

/** A line's extra column (Fields ▾): a fixed one, or a custom field by `field:<id>`. */
export type TaskListColumn = 'column' | 'parent' | 'owner' | 'agent' | 'due' | 'sprint' | 'priority' | `field:${string}`
