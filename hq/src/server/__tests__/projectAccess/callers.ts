/** The ways a tool is called for a person: by their own connection, by a run in their own space, by a run in the project, and by a conversation only they are in. */
import type { CapabilityClaims } from '@agenthix/core'
import { prisma } from '../../../test/db'
import * as site from '../../../test/fakes/siteRuntimeStore'
import { connectionCaller } from '../../../shared/testing/connectionCaller'
import type { CallerContext } from '../../controlplane/types'
import type { TurnCapability } from '../../../conversations/contract'
import { turnCapability } from '../../controlplane/__tests__/turnFixtures'
import type { ProjectWorld } from './world'

export const WAYS = ['connection', 'own space', 'in the project', 'own chat'] as const
export type Way = (typeof WAYS)[number]

export async function callerOf(way: Way, userId: string, w: ProjectWorld): Promise<CallerContext> {
  if (way === 'connection') return connectionCaller({ userId, role: 'MEMBER' })
  if (way === 'own chat') return { kind: 'turn', turn: await turnOf([userId], userId, w) }
  const inProject = way === 'in the project'
  const session = await prisma.agentSession.create({ data: {
    userId, agentId: w.agent.id, sessionType: 'chat', primaryOwnerType: inProject ? 'project' : 'user', primaryOwnerId: inProject ? w.project.id : userId,
  } as never })
  const claims: CapabilityClaims = {
    tokenType: 'capability', userId, runner: inProject ? { kind: 'project', projectId: w.project.id } : { kind: 'person', userId }, startedBy: 'person',
    agentId: w.agent.id, sessionId: session.id, projectId: inProject ? w.project.id : null, workspaceId: null, taskId: null, role: 'MEMBER', siteId: w.site.siteId,
    permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
  }
  // The run itself, as its site has it: the tools that act in a run's own place check the run they name is this one.
  site.addRun(w.site.siteId, { id: `run-of-${session.id}`, sessionId: session.id, agentId: w.agent.id, status: 'RUNNING' })
  return { kind: 'run', claims }
}

/** A turn answering `askerId` in a conversation these people are in, in the asker's own space. */
export async function turnOf(people: string[], askerId: string, w: ProjectWorld): Promise<TurnCapability> {
  const [opener, ...others] = people
  const conversation = await prisma.conversation.create({ data: {
    home: 'PERSON', openedById: opener!, agentId: w.agent.id,
    members: { create: [{ personId: opener!, role: 'ADMIN', addedById: opener! }, ...others.map(personId => ({ personId, role: 'MEMBER' as const, addedById: opener! }))] },
  } })
  return turnCapability({ conversationId: conversation.id, turnId: `turn-${conversation.id}`, agentId: w.agent.id, actingUserId: askerId })
}

/** The run that calls, for a tool that takes it. */
export const runOf = (caller: CallerContext) => (caller.kind === 'run' ? { runId: `run-of-${caller.claims.sessionId}` } : {})
