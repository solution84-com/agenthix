/**
 * The agent a tool gives a task to (`assignedAgentId`): one of the project's by its id, "me" for whoever is calling, or
 * null for none. "me" is the connection itself for an agent outside Agenthix (O13), and otherwise the agent that calls.
 */
import { ControlPlaneError, type CallerContext } from '../../server/controlplane/types'
import { asControlPlane } from '../../server/controlplane/asControlPlane'
import { callerActor } from '../../server/controlplane/runOnBehalfOf'
import type { TaskEditor } from '../taskWords'
import { requireMayHold } from './access'
import { assignTask } from './assign'
import type { Holder } from './holder'

export type AssignArgs = { assignedAgentId?: string | null }

const NO_SUCH_AGENT = 'That agent is not assigned to this project. assignedAgentId is an agent’s id, "me" or null, never a person: a person owns a task, or a subtask of it. Nothing was changed.'

export const isMe = (words: string) => words.trim().toLowerCase() === 'me'

export function callingAgent(ctx: CallerContext): NonNullable<Holder> {
  if (ctx.kind === 'connection') return { kind: 'connection', userId: ctx.connection.userId, connectionId: ctx.connection.connectionId, name: ctx.connection.name }
  return { kind: 'agent', agentId: ctx.kind === 'run' ? ctx.claims.agentId : ctx.turn.agentId }
}

/** Undefined when the call doesn't say. Refused, before anything is written, when it names none that can work there. */
export async function holderAsked(ctx: CallerContext, projectId: string, { assignedAgentId: given }: AssignArgs): Promise<Holder | undefined> {
  if (given === undefined) return undefined
  if (!given?.trim()) return null
  const to: Holder = isMe(given) ? callingAgent(ctx) : { kind: 'agent', agentId: given.trim() }
  await asControlPlane(() => requireMayHold(projectId, to)).catch(e => {
    if (to.kind === 'agent' && e instanceof ControlPlaneError && e.code === 'invalid') throw new ControlPlaneError('invalid', NO_SUCH_AGENT)
    throw e
  })
  return to
}

export const assignByTool = (ctx: CallerContext, taskId: string, to: Holder, by: TaskEditor | undefined): Promise<boolean> =>
  asControlPlane(() => assignTask({ taskId, to, actor: callerActor(ctx), by }))
