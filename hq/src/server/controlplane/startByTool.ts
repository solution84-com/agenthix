/**
 * An agent's tool starting a task (adr-0175): after the start gate (startGate.ts) let the call through, the task is
 * put in its agent's line — from no run pending, never over one queued, going, failed or blocked — and claimed. It
 * runs now when the agent is free in the project, else next in rank order.
 */
import { prisma } from 'wasp/server'
import type { Agent, Prisma } from '@prisma/client'
import { taskRunner, type RunTaskResult } from '../../agents/TaskRunner'
import { askedToStart } from '../../projects/taskQueueing'
import { notifyBoardsOfTasks } from '../../projects/boardNotify'
import { notBeforeItsTime } from '../../projects/notBeforeItsTime'
import type { Queuer } from '../../projects/taskOnBehalfOf'
import { recordTakenUp, takenUpBy, TAKE_UP_SELECT } from '../../projects/takeUp'
import { ownerHasRead } from '../../projects/owner/changeOwner'
import { READ_BY_A_MEMBER } from '../../projects/taskWords'
import type { StartGate } from './startGate'

export const STARTED_BY_TOOL_REASON = 'started by an agent'

type Allowed = Extract<StartGate, { refusal: null }>

/**
 * Puts the task in line and starts it. Returns null when it had a run pending, going, failed or blocked, or a start
 * time still to come, meanwhile: nothing was changed.
 */
export async function startByTool(task: { id: string; projectId: string }, agent: Agent, gate: Allowed, queuer: Queuer): Promise<RunTaskResult | null> {
  const inPerson = await startedInPerson(task.id, gate, queuer)
  const { count } = await prisma.task.updateMany({
    where: {
      id: task.id, projectId: task.projectId, assignedAgentId: agent.id, runState: 'RUN_NONE', archived: false,
      ...notBeforeItsTime(new Date()),
    },
    data: { ...askedToStart(gate.startedBy, queuer, STARTED_BY_TOOL_REASON, gate.depth), ...inPerson.data },
  })
  if (count === 0) return null
  await inPerson.record()
  if (gate.startedBy === 'person' && gate.personId) await ownerHasRead(task.id, gate.personId)
  await notifyBoardsOfTasks([task.id])
  return taskRunner.runTask(task.id, agent, gate.startedBy, gate.personId)
}

/**
 * What a person's own start, through their connection, writes besides: they have read what the task says, and take it
 * up (access.md A10); `record` says so in its activity, once written. Nothing for an agent's start: one reworded by someone who can't see the work is held.
 */
export async function startedInPerson(taskId: string, gate: Allowed, queuer: Queuer): Promise<{ data: Prisma.TaskUpdateManyMutationInput; record: () => Promise<void> }> {
  if (gate.startedBy !== 'person' || !gate.personId) return { data: {}, record: async () => {} }
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: TAKE_UP_SELECT })
  const takes = task ? await takenUpBy(task, gate.personId) : {}
  return {
    data: { ...READ_BY_A_MEMBER, ...takes },
    record: async () => { if (task) await recordTakenUp(taskId, task.onBehalfOfUserId, takes, queuer.kind === 'person' ? queuer.via : undefined) },
  }
}
