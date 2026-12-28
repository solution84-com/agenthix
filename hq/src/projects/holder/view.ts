/** The connected agent that does a task, as every screen and tool names it: "Claude Code, for Avery". */
import type { Prisma } from '@prisma/client'
import { isReportQuiet, type AgentReport, type AgentReportState, type ExecutionState, type TaskState } from '@agenthix/core'
import { PERSON_SELECT, personSummary, type PersonRow } from '../../server/identity/personSummary'

/** Whose connection it is, and `via`, the connection's name. */
export type ConnectedAgent = {
  userId: string; name: string; avatarUrl: string | null; via: string
  /** What it last said of its work; absent when it said nothing, the task is done, or the reader doesn't see the work. */
  report?: AgentReport
}

/** Read with a task wherever its agent is shown. */
export const CONNECTED_AGENT_SELECT = {
  state: true, assignedUser: { select: PERSON_SELECT }, assignedViaConnection: true,
  reportedState: true, reportedWhere: true, reportedLink: true, reportedAt: true,
} as const satisfies Prisma.TaskSelect

type Row = {
  state: TaskState; assignedUser: PersonRow | null; assignedViaConnection: string | null
  reportedState: AgentReportState | null; reportedWhere: string | null; reportedLink: string | null; reportedAt: Date | null
}

/** `seesWork`: whether the reader reads the project's work; to anyone else it says nothing of what it is doing. */
export function connectedAgentOf(t: Row, seesWork: boolean): ConnectedAgent | null {
  if (!t.assignedUser || !t.assignedViaConnection) return null
  const { userId, name, avatarUrl } = personSummary(t.assignedUser)
  const report = seesWork && t.state !== 'DONE' && t.reportedState && t.reportedAt
    ? { state: t.reportedState, at: t.reportedAt.toISOString(), where: t.reportedWhere, link: t.reportedLink } : null
  return { userId, name, avatarUrl, via: t.assignedViaConnection, ...(report ? { report } : {}) }
}

/**
 * Where a connected agent's task sits among the execution states, for who sees the work: running or needing its person
 * while it last said so, else not started, as after a Stop here. A running one gone quiet isn't known to run (R3). Null
 * for a task it doesn't have, or one that is done.
 */
export function connectedStateOf(t: Row, now = new Date()): ExecutionState | null {
  if (!t.assignedUser || !t.assignedViaConnection || t.state === 'DONE') return null
  if (t.reportedState === 'NEEDS_YOU') return 'NEEDS_YOU'
  const running = t.reportedState === 'RUNNING' && t.reportedAt && !isReportQuiet({ state: 'RUNNING', at: t.reportedAt.toISOString() }, now)
  return running ? 'RUNNING' : 'NOT_STARTED'
}
