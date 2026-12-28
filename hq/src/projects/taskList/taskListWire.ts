/**
 * A task list's answer (spec T1–T5), to hq's own pages: the rows of one page, the scorecards' counts and what each
 * filter offers. Not part of the client protocol: the mobile app reads `getTasks` and `getMyTasks`. Its shape is the
 * one `@agenthix/ui/tasks`' `TaskListPageData` draws, so a page passes it on as it is.
 */
import type { ExecutionState, TaskPointer, TaskState, TaskTypeKind } from '@agenthix/core'
import type { ConnectedAgent } from '../holder/view'
import type { TaskWaitsFor } from '../../questions/waiting'
import type { TaskListCounts } from './taskListRules'

export type TaskListRowWire = {
  id: string
  key: string
  number: number
  title: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH'
  /** Its task state, and what an agent is doing with it (adr-0174), set by the system; null to someone who doesn't see the work. */
  state: TaskState
  executionState: ExecutionState | null
  type: { name: string; icon: string; kind: TaskTypeKind }
  /** Its column, by name; a task not placed yet shows its state's name. */
  column: { id: string | null; name: string }
  project: { id: string; key: string; name: string }
  /** Whose task it is; someone erased is "Former member". */
  owner: { userId: string; name: string }
  agent: { id: string; name: string; handle: string } | null
  /** The connected agent that does it, when no agent of the project does. */
  connectedAgent: ConnectedAgent | null
  /** What its run is doing, after the state, in its avatar's words ("asked you something"); null to someone who doesn't see the work. */
  runDetail: string | null
  /** Whom it waits for an answer from (Home and Questions spec, O10); null for nobody. */
  waitsFor: TaskWaitsFor | null
  /** The task it is a subtask of, as the reader is shown it. */
  parent: TaskPointer | null
  sprint: { id: string; name: string } | null
  /** `YYYY-MM-DD`: its own due date, never its milestone's. */
  due: string | null
  late: boolean
  /** Its value in each custom field, by the field's id. */
  fields: Record<string, { optionId: string; name: string }>
  updatedAt: string
  createdAt: string
  /** Everything beneath it, at every level, in any project (`planning/progress.ts`); null when there is nothing: how many, how many done, and how many of those the reader sees stand in each open state. */
  progress: { done: number; total: number; backlog: number; todo: number; inProgress: number } | null
}

export type TaskListOption = { id: string; name: string }
export type TaskListFieldOption = TaskListOption & { options: TaskListOption[] }

export type TaskListPageWire = {
  rows: TaskListRowWire[]
  hasMore: boolean
  /** Every task the list holds, before its search, filters and scorecard. */
  total: number
  /** Over the filters, whichever scorecard is chosen. */
  counts: TaskListCounts
  options: {
    /** Types are named, so their id is their name. */
    types: TaskListOption[]
    /** The statuses its tasks have, Backlog's first: each one's id is what the filter takes. */
    statuses: Array<TaskListOption & { state: TaskState }>
    /** The parents the rows have, and the rows that may have subtasks, of those the reader can open, with their keys. */
    parents: Array<TaskListOption & { key: string }>
    sprints: TaskListOption[]
    /** Whose tasks the rows are; none on Your tasks, which are all the reader's own. */
    owners: TaskListOption[]
    agents: TaskListOption[]
    projects: TaskListOption[]
    /** A project's single-select fields with their options; none on Your tasks. */
    fields: TaskListFieldOption[]
  }
}
