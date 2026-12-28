/** What Home and a project's Overview are told of tasks (Home and Questions spec, Now and Next), shared by hq's reads and the screens. */
import type { AgentRef, AgentReport, TaskState } from '@agenthix/core'
import type { TaskWaitsFor } from '../../questions/waiting'
import type { ConnectedAgent } from '../holder/view'
import type { Count } from '../planning/progress'
import type { WorkProject } from './needs'

/**
 * A task's row. What its runs do and what it waits for are told only to who sees the work: to anyone else `doing`,
 * `waitsFor` and `quietDays` are null, whatever they are.
 */
export type WorkRow = {
  id: string
  key: string
  title: string
  project: WorkProject
  parentId: string | null
  state: TaskState
  /** `YYYY-MM-DD`. */
  due: string | null
  /** How many days past its due date; 0 when it isn't, or it is done. */
  lateDays: number
  /** Why it is at risk, in words. */
  atRisk: string | null
  owner: { you: boolean; userId: string; name: string; avatarUrl: string | null }
  /** The project's agent that has it, or the connected one; never both. */
  agent: (AgentRef & { avatarUrl: string | null }) | null
  connected: ConnectedAgent | null
  /** Its run, or what a connected agent last said: `waiting` for an agent, a slot or a site. */
  doing: 'running' | 'waiting' | 'needsYou' | 'failed' | null
  /** When a connected agent that has gone quiet was last heard from (R3). */
  lastHeard: AgentReport | null
  /** Whether what it needs is the reader's to give: their run, or their task. */
  mine: boolean
  /** Whose it is to give, by name. */
  whose: string
  waitsFor: TaskWaitsFor | null
  /** How far what is beneath it is; null when nothing is. */
  subtasks: Count | null
  /** Days with nothing happening, once there are enough of them to say so. */
  quietDays: number | null
  /** The project has a sprint running, and it isn't in it. */
  notInSprint: boolean
  /** Now's In progress tasks that are part of it. */
  beneath: WorkRow[]
}

/** `more`: how many there are that aren't sent. */
export type WorkList = { rows: WorkRow[]; more: number }

export type WorkCounts = {
  running: number
  /** Runs in line for an agent, a slot or a site. */
  waiting: number
  late: number
  /** By how many days the latest is. */
  latestBy: number
  /** Not started, and due from today to Sunday. */
  dueThisWeek: number
  dueToday: number
}
