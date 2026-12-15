/**
 * A task as a client reads it from hq: its own fields, the lists and the one task the Tasks tool, Your tasks and
 * the task page read, its comments, and the arguments and answers of the task operations (Wasp queries and
 * actions, sent with superjson). Dates are `Date`: superjson carries them as dates, and the client receives a
 * `Date`. A board's view of a task is ./boards.ts; a task's session ./taskSession.ts.
 */
import type { TaskRunState } from '../models/task.js'
import type { TaskState, TaskTypeKind, TaskTypeRef, TypeColumnRef } from '../tasks/taskModel.js'
import type { ExecutionState } from '../tasks/executionState.js'
import type { ProjectFields } from './projects.js'
import { clientKnowsSince } from './protocol.js'
import type { RunWaitNote } from './runs.js'

export type { TaskRunState } from '../models/task.js'

export type TaskPriorityLevel = 'LOW' | 'MEDIUM' | 'HIGH'
export type CommentAuthorType = 'AGENT' | 'USER'

/** The client protocol version that first carries the task type kind `INITIATIVE`. */
export const INITIATIVE_TYPE_SINCE = '1.12'

/** The kind hq sends a client that stated `clientVersion`: to one before 1.12 an Initiative is a type of the project's own. */
export function taskTypeKindForClient(kind: TaskTypeKind, clientVersion: string | null | undefined): TaskTypeKind {
  return kind === 'INITIATIVE' && !clientKnowsSince(INITIATIVE_TYPE_SINCE, clientVersion) ? 'CUSTOM' : kind
}

/**
 * What a task points to that may be in another project: its parent or its milestone. One the reader can't open has its
 * name and date and nothing else: no id, no key, no project.
 */
export type TaskPointer = {
  name: string
  /** A parent's finish, or a milestone's date; null while it has none. */
  date: Date | null
  id?: string
  key?: string
}

/** A task's milestone: `releasedAt` once it is released. */
export type TaskMilestonePointer = TaskPointer & { releasedAt: Date | null }

/** An agent where a task names it. */
export type AgentRef = { id: string; name: string; handle: string }

/**
 * A task's own fields, as hq stores them. `runStateReason` is the one a person should read (hq swaps a held
 * task's stored reason for it). `labels` is a list of words; `planStart` and `planFinish` are calendar dates.
 */
export type TaskFields = {
  id: string
  title: string
  description: string | null
  projectId: string
  number: number
  /** Its type; absent while it has none. */
  typeId?: string
  /** One of its type's columns; absent while it has none. */
  columnId?: string
  /** Its task state, the state of its column, Backlog first. */
  state: TaskState
  /** Its place in the project's one order: compared as text, never shown. */
  rank?: string
  sprintId: string | null
  /** The model its runs use, when one was picked for the task; null or absent: the agent's own. */
  modelChoice?: string | null
  assignedAgentId: string | null
  priority: TaskPriorityLevel
  labels: string[]
  archived: boolean
  doneAt: Date | null
  /** Where its latest run stands, in more detail than `executionState`: queued, running, or what it waits for. */
  runState: TaskRunState
  /** What an agent is doing with it now, set by the system from its latest run. */
  executionState: ExecutionState
  runStateReason: string | null
  runId: string | null
  /** Its latest run's result, as that run stated it: null when that run stated none, or it has had no run. */
  result: string | null
  lastWorkedAt: Date | null
  runStartedBy: string | null
  runOnBehalfOfUserId: string | null
  queueDepth: number
  onBehalfOfUserId: string
  queuedByUserId: string | null
  queuedByAgentId: string | null
  queuedBySessionId: string | null
  scheduleAt: Date | null
  scheduleNextDueAt: Date | null
  scheduleSetByUserId: string | null
  scheduleSetByAgentId: string | null
  planStart: Date | null
  planFinish: Date | null
  /**
   * Its parent's id, where that is an epic of the same project.
   *
   * @deprecated since 1.12; stops working in 3.0. Use `parent` instead.
   */
  epicId: string | null
  /** The task it is part of (since 1.12), of any type, in any project; null: none. */
  parent?: TaskPointer | null
  /** What it is due for (since 1.12), its own or its nearest ancestor's; null: nothing. */
  milestone?: TaskMilestonePointer | null
  milestoneId: string | null
  createdAt: Date
  updatedAt: Date
}

export type TaskProjectRef = { id: string; name: string; key: string }

/** A task in a project's list (`getTasks`): its agent, its type and column, and why its run waits. */
export type ProjectTaskListItem = TaskFields & {
  assignedAgent: AgentRef | null
  /** Its type; absent while it has none. */
  type?: TaskTypeRef
  /** Its column, by name: a screen shows the column only, never the state beside it. */
  typeColumn?: TypeColumnRef
  runWait: RunWaitNote | null
}

/** A task in Your tasks (`getMyTasks`), and one task opened by id (`getTask`): with its project too. */
export type TaskListItem = ProjectTaskListItem & { project: TaskProjectRef }

/** One task opened by its key (`getTaskByKey`): its key, and its project's own fields. */
export type TaskByKey = ProjectTaskListItem & { taskKey: string; project: ProjectFields }

/** A comment on a task. */
export type TaskCommentFields = {
  id: string
  taskId: string
  authorType: CommentAuthorType
  agentId: string | null
  userId: string | null
  runId: string | null
  content: string
  /** The top-level comment this one replies to; null or absent on a top-level comment. Replies go one level deep. */
  parentId?: string | null
  /** Whether it was saved from the task's conversation; absent or false: written in the comments. */
  savedFromConversation?: boolean
  /** Whether everyone who sees the task may read it (since 1.12); false: only those who see the project's work. */
  open?: boolean
  /** When its writer last changed it (since 1.12). */
  editedAt?: Date | null
  /** On a top-level comment, when its topic was settled, and by whom (since 1.12); null while it is open. */
  resolvedAt?: Date | null
  resolvedById?: string | null
  /** The people it names (since 1.12), each by the name they go by now. */
  mentions?: Array<{ userId: string; name: string }>
  createdAt: Date
}

/** A comment as `addTaskComment` answers it: with the agent that wrote it, when one did. */
export type TaskCommentView = TaskCommentFields & { agent: AgentRef | null }

/** A comment in a task's list: who wrote it by name — "You" for the reader, null for an agent's. */
export type TaskCommentListItem = TaskCommentView & { userName: string | null }

// ── Arguments and answers ──

export type GetTasksArgs = {
  projectId: string
  /** Only tasks in this task state. */
  state?: TaskState
  includeArchived?: boolean
}
export type TaskIdArgs = { taskId: string }
export type GetTaskByKeyArgs = { taskKey: string }
/**
 * `parentId` makes it a reply to that top-level comment of the same task; `savedFromConversation` marks a comment
 * saved from the task's conversation.
 */
export type AddTaskCommentArgs = { taskId: string; content: string; parentId?: string | null; savedFromConversation?: boolean }

/** An optional field sent as null is as one left out. */
export type CreateTaskArgs = {
  projectId: string
  title: string
  description?: string | null
  /** One of the project's task types; omitted: Task. */
  typeId?: string | null
  /** One of the type's columns; omitted: the type's default Backlog column, unless `state` is given. */
  columnId?: string | null
  /** A task state, landing on the type's default column for it. */
  state?: TaskState | null
  assignedAgentId?: string | null
  /** Any case: "high" and "HIGH" are one. */
  priority?: string
  labels?: string[]
}

/** `columnId` names one of the task's type's columns. */
export type MoveTaskToColumnArgs = { taskId: string; columnId: string }

/** How many runs a Stop cancelled on the task's site. */
export type StopResult = { cancelled: number }
export type StopTaskSessionArgs = { sessionId: string }
