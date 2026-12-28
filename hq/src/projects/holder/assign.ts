/**
 * Choosing a task's agent (Home and Questions spec, O2, O4, O6): the one place it is written, but for an agent leaving a project. It
 * starts nothing and gives no access. Written only over the agent that was read, so of two at once the later one is told.
 */
import { HttpError, prisma } from 'wasp/server'
import { triggerSnapshotPush } from '../../server/dashboard/debouncedPush'
import { taskLeadChanged } from '../../conversations/taskThread/lifecycle'
import { notifyBoardsOfTasks } from '../boardNotify'
import { recordTaskActivity, type TaskActor } from '../taskActivity'
import { recordTakenUp, takenUpBy, TAKE_UP_SELECT } from '../takeUp'
import { clearEndedRun } from '../clearRun'
import { CONNECTED_AGENT_HAS_IT_REASON, NO_AGENT_REASON, isAnswerWait } from '../../agents/taskExecutionReasons'
import { withdrawPendingRun } from '../taskRunMoves'
import type { TaskEditor } from '../taskWords'
import { requireMayHold } from './access'
import { columnsOf, heldAs, holderOf, sameHolder, type Holder } from './holder'

export const CHANGED_MEANWHILE = 'Someone else has changed this task’s agent meanwhile. Nothing was changed.'
const RUNNING = 'Its agent is working on it now. Stop the run first, or take it when the run has ended. Nothing was changed.'
const WAITING = 'Its agent waits for an answer. Stop it waiting first. Nothing was changed.'

/** Why a start time passed and nothing ran, said until another agent has the task. */
const STARTED_NOTHING: readonly string[] = [NO_AGENT_REASON, CONNECTED_AGENT_HAS_IT_REASON]

const HOLDER_SELECT = { assignedAgentId: true, assignedUserId: true, assignedConnectionId: true, assignedViaConnection: true } as const

/** The activity's words of a change, by id; `fromAgentId` and `toAgentId` are always there, as before a task could have a connected agent. */
function assignedDetail(from: Holder, to: Holder) {
  return {
    fromAgentId: from?.kind === 'agent' ? from.agentId : null, toAgentId: to?.kind === 'agent' ? to.agentId : null,
    ...(from?.kind === 'connection' ? { fromUserId: from.userId, fromVia: from.name } : {}),
    ...(to?.kind === 'connection' ? { toUserId: to.userId, toVia: to.name } : {}),
  }
}

export type Assignment = {
  taskId: string
  to: Holder
  actor: TaskActor
  /** Who chooses it, where a person is behind it: an agent given a task nobody who works here owns takes it up for them (O12). */
  by?: Pick<TaskEditor, 'userId'>
  /** Its agent when whoever changes it last looked (`heldAs`): with another now, nothing is changed. */
  seen?: string
}

/** Resolves whether its agent changed. The caller has asked who may do it (`requireTaskAccess`, or a tool's own check). */
export async function assignTask({ taskId, to, actor, by, seen }: Assignment): Promise<boolean> {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { ...HOLDER_SELECT, ...TAKE_UP_SELECT } })
  if (!task) throw new HttpError(404, 'Task not found')
  const from = holderOf(task)
  // The same change sent again, its answer having been lost, is done.
  if (sameHolder(from, to)) return false
  if (seen !== undefined && heldAs({ agentId: task.assignedAgentId, connected: from?.kind === 'connection' ? { userId: from.userId, via: from.name } : null }) !== seen) throw new HttpError(409, CHANGED_MEANWHILE)
  await requireMayHold(task.projectId, to)
  const connected = to?.kind === 'connection'
  // The run's end frees its agent for the next task by the task's agent, so that one stays until then.
  if (connected && task.runState === 'RUN_ACTIVE') throw new HttpError(409, RUNNING)
  if (connected && task.runState === 'RUN_BLOCKED' && isAnswerWait(task.runStateReason)) throw new HttpError(409, WAITING)
  const takesUp = by && to?.kind === 'agent' ? await takenUpBy(task, by.userId) : {}

  const { count } = await prisma.task.updateMany({
    // As it was read, column by column: a person deleted meanwhile leaves the others as they were.
    where: { id: taskId, assignedAgentId: task.assignedAgentId, assignedUserId: task.assignedUserId, assignedConnectionId: task.assignedConnectionId, ...(connected ? { runState: { not: 'RUN_ACTIVE' as const } } : {}) },
    data: { ...columnsOf(to), ...takesUp, ...(to && STARTED_NOTHING.includes(task.runStateReason ?? '') ? { runStateReason: null } : {}) },
  })
  if (count === 0) throw new HttpError(409, CHANGED_MEANWHILE)
  // Only the project's own agents run here: a start that waits goes with the agent, and so does what its last run stopped on.
  if (connected) {
    await withdrawPendingRun(taskId)
    await clearEndedRun(taskId)
  }
  await recordTakenUp(taskId, task.onBehalfOfUserId, takesUp, actor?.kind === 'person' ? actor.via : undefined)
  await recordTaskActivity({ taskId, kind: 'ASSIGNED', actor, detail: assignedDetail(from, to) })
  await taskLeadChanged([taskId], task.assignedAgentId, to?.kind === 'agent' ? to.agentId : null, connected)
  await notifyBoardsOfTasks([taskId])
  triggerSnapshotPush()
  return true
}

/** Open tasks lose the connected agent that can do no more of them (O13): they have no agent, and their owner as before. */
async function letGo(where: { projectId?: string; assignedUserId?: string; assignedConnectionId?: string }): Promise<void> {
  const held = await prisma.task.findMany({ where: { ...where, state: { not: 'DONE' } }, select: { id: true, ...HOLDER_SELECT } })
  if (held.length === 0) return
  await prisma.task.updateMany({ where: { ...where, id: { in: held.map(t => t.id) } }, data: columnsOf(null) })
  await recordTaskActivity(held.map(t => ({ taskId: t.id, kind: 'ASSIGNED' as const, actor: null, detail: assignedDetail(holderOf(t), null) })))
  await notifyBoardsOfTasks(held.map(t => t.id))
  triggerSnapshotPush()
}

/** Someone no longer works in a project, or in any (null): neither do their connections. */
export const releaseConnectionsOf = (projectId: string | null, userId: string) => letGo({ ...(projectId && { projectId }), assignedUserId: userId })

export const releaseConnection = (connectionId: string) => letGo({ assignedConnectionId: connectionId })
