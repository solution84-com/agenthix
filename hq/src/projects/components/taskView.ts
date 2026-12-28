import type { ExecutionState, TaskState } from '@agenthix/core'
import type { ConnectedAgent, runWaitText } from '@agenthix/ui/tasks'

/** A task as its page reads it. */
export interface TaskView {
  id: string
  typeId?: string | null
  columnId?: string | null
  state?: TaskState
  parent?: { id?: string; key?: string; name: string } | null
  sprintId?: string | null
  boardId?: string | null
  planFinish?: string | Date | null
  scheduleAt?: string | Date | null
  title: string
  description: string | null
  /** Null to someone who doesn't see the project's work, to whom the page draws nothing of a run. */
  runState: string
  runStateReason: string | null
  executionState?: ExecutionState
  result: string | null
  type?: { name: string; kind: string } | null
  archived?: boolean
  priority: string
  planStart?: string | Date | null
  runWait: Parameters<typeof runWaitText>[0]
  assignedAgentId: string | null
  assignedAgent: { name: string } | null
  connectedAgent?: ConnectedAgent
  column: string | null
  projectId: string
  onBehalfOfUserId?: string | null
  runOnBehalfOfUserId?: string | null
}
