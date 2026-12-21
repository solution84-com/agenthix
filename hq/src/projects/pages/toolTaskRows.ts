import { needsPerson, type ToolTask } from '@agenthix/ui/tasks'
import { NO_AGENT_REASON } from '../../agents/taskExecutionReasons'
import { heldForAccess } from '../needsYou'

type When = string | Date | null | undefined

/** A task as `getTasks`, `getMyTasks` and `getTask` return it, cast at the boundary. */
export interface TaskRowData {
  id: string
  number: number
  title: string
  /** Its task state (always sent by this hq). */
  state?: string
  priority: string
  /** Null to someone who doesn't see the project's work. */
  runState: string | null
  runStateReason: string | null
  assignedAgentId: string | null
  assignedAgent: { id: string; name: string; handle: string | null } | null
  /** Its column, as its type names it. */
  typeColumn?: { name: string } | null
  scheduleNextDueAt?: When
  lastWorkedAt?: When
  updatedAt?: When
  doneAt?: When
  result: string | null
  createdAt: string | Date
  project?: { id: string; key: string; name: string } | null
}

/** What a list that draws a run reads where the reader isn't told of one: nothing to draw, nothing that needs them. */
const NO_RUN = 'RUN_NONE'

const iso = (v: When): string | null => (v ? new Date(v).toISOString() : null)

/** Would run, but has no agent: queued with none, or a start time that fell due with none. */
export function waitsForAgent(row: Pick<TaskRowData, 'runState' | 'runStateReason' | 'assignedAgentId'>): boolean {
  if (row.assignedAgentId) return false
  return row.runState === 'RUN_QUEUED'
    || (row.runState === 'RUN_NONE' && row.runStateReason === NO_AGENT_REASON)
}

export function toToolTask(row: TaskRowData, project: { id: string; key: string; name: string }): ToolTask {
  const p = row.project ?? project
  return {
    id: row.id,
    key: `${p.key}-${row.number}`,
    title: row.title,
    priority: (row.priority as ToolTask['priority']),
    state: row.state ?? 'BACKLOG',
    runState: row.runState ?? NO_RUN,
    runStateReason: row.runStateReason,
    agent: row.assignedAgent ? { id: row.assignedAgent.id, name: row.assignedAgent.name, handle: row.assignedAgent.handle ?? '' } : null,
    columnLabel: row.typeColumn?.name ?? null,
    project: { id: p.id, key: p.key, name: p.name },
    waitsForAgent: waitsForAgent(row),
    heldForAccess: heldForAccess(row),
    startsAt: iso(row.scheduleNextDueAt),
    workingSince: row.runState === 'RUN_ACTIVE' ? iso(row.lastWorkedAt ?? row.updatedAt) : null,
    doneAt: iso(row.doneAt),
    result: row.result,
    createdAt: iso(row.createdAt) ?? '',
  }
}

/**
 * How many of these rows need the person: the navigation's count, from the same rule as the lists' group. It counts
 * across projects, so a task held because its person lost access, which waits for its project's admins, is not in it.
 */
export function needsYouCount(rows: Pick<TaskRowData, 'state' | 'runState' | 'runStateReason' | 'assignedAgentId'>[]): number {
  return rows.filter(r => needsPerson({ state: r.state, runState: r.runState ?? NO_RUN, waitsForAgent: waitsForAgent(r), heldForAccess: heldForAccess(r) })).length
}
