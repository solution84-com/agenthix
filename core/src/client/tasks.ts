/**
 * A task as a client reads it from hq: its own fields, the lists and the one task the Tasks tool, Your tasks and
 * the task page read, its comments, and the arguments and answers of the task operations (Wasp queries and
 * actions, sent with superjson). Dates are `Date`: superjson carries them as dates, and the client receives a
 * `Date`. A board's view of a task is ./boards.ts; a task's session ./taskSession.ts.
 */
import type { TaskRunState } from '../models/task.js'
import type { TaskState, TaskTypeRef, TypeColumnRef } from '../tasks/taskModel.js'
import type { AgentReport } from '../tasks/agentReport.js'
import type { ExecutionState } from '../tasks/executionState.js'
import type { ProjectFields } from './projects.js'
import type { RunWaitNote } from './runs.js'

export type { TaskRunState } from '../models/task.js'

export type TaskPriorityLevel = 'LOW' | 'MEDIUM' | 'HIGH'
export type CommentAuthorType = 'AGENT' | 'USER'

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

/** A task's milestone, and whether it is released: never the day it was, which is its own project's to know. */
export type TaskMilestonePointer = TaskPointer & { released: boolean }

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
  /**
   * Where its latest run stands, in more detail than `executionState`: queued, running, or what it waits for. Null to a
   * reader who doesn't see the project's work, whether or not it ever ran.
   */
  runState: TaskRunState | null
  /** What an agent is doing with it now, set by the system from its latest run; null as `runState` is. */
  executionState: ExecutionState | null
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
  /** The task it is part of, of any type, in any project; null: none. */
  parent: TaskPointer | null
  /** What it is due for, its own or its nearest ancestor's; null: nothing. */
  milestone?: TaskMilestonePointer | null
  milestoneId: string | null
  /** Whether it is operational, work done whatever the plan says and due for no milestone (since 2.2): its `own`, or from the nearest task `above` it that says; null: it isn't. */
  operational?: 'own' | 'above' | null
  /** The products it is for, by id (since 2.1): each one its project works on, or one under it; its own, never its parent's. */
  productIds?: string[]
  createdAt: Date
  updatedAt: Date
}

export type TaskProjectRef = { id: string; name: string; key: string }

/** A task in a project's list (`getTasks`): its agent, its type and column, and why its run waits. */
export type ProjectTaskListItem = TaskFields & {
  assignedAgent: AgentRef | null
  /** The connected agent that does it, when no agent of the project does: `via`, for the person whose connection it is (since 2.3). */
  connectedAgent?: { userId: string; name: string; via: string; /** What it last said of its work, to who sees the project's work. */ report?: AgentReport }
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
  /** Whether it was saved from the task's conversation, as comments could be before 2.0; absent or false: written in the comments. */
  savedFromConversation?: boolean
  /** Whether everyone who sees the task may read it; false: only those who see the project's work. */
  open?: boolean
  /** When its writer last changed it. */
  editedAt?: Date | null
  /** On a top-level comment, when its topic was settled, and by whom; null while it is open. */
  resolvedAt?: Date | null
  resolvedById?: string | null
  /** The people it names, each by the name they go by now. */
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
/** `parentId` makes it a reply to that top-level comment of the same task. */
export type AddTaskCommentArgs = { taskId: string; content: string; parentId?: string | null }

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
  /** The task it is made under: any the person can open, in any project. */
  parentId?: string | null
  /** Any case: "high" and "HIGH" are one. */
  priority?: string
  labels?: string[]
  /** The products it is for, by id (since 2.1); omitted: the project's one product, when it works on exactly one. */
  productIds?: string[] | null
}

/** `columnId` names one of the task's type's columns. */
export type MoveTaskToColumnArgs = { taskId: string; columnId: string }

/** How many runs a Stop cancelled on the task's site. */
export type StopResult = { cancelled: number }
export type StopTaskSessionArgs = { sessionId: string }
