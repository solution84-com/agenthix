/**
 * Who calls an artefact tool, and the places they reach with it. A person's connection reaches what its person does,
 * in the projects it is limited to; one so limited has nothing of its person's own status update, which is drawn from
 * all of them. A run reaches its own place alone, found from its signed capability and never from what it is told, and
 * only while the person it works for may: in that person's own space, their status update, unless its conversation has
 * other people in it, whom its answer would show it to.
 */
import { prisma } from 'wasp/server'
import { CLOSED_REFUSAL } from '../projects/closedProject'
import type { ProjectStanding } from '../projects/membership'
import { isSpaceProject } from '../projects/personalProject'
import { capabilityWrites } from '../artefacts/caller'
import { sessionMayUseMemory } from '../conversations/memory/memoryRule'
import { runOfCapability } from '../server/controlplane/capabilityRun'
import { actingPerson, isOwnStorageChat } from '../server/controlplane/runPerson'
import { ControlPlaneError, type CallerContext, type ConnectionGrant, type RunCaller } from '../server/controlplane/types'
import { standingAt } from './access'
import { grantStanding } from './grants'
import type { ArtefactOwner } from './holder'
import type { PublishedBy } from './publish'

export type ArtefactCaller = {
  /** Whose authority it is. */
  userId: string
  by: PublishedBy
  /** The connection it came through; null for a run. */
  grant: ConnectionGrant | null
  /** The one place of a run; null for a connection, which names a project. */
  own: ArtefactOwner | null
  standing: (owner: ArtefactOwner) => Promise<ProjectStanding>
}

export function connectionOf(ctx: CallerContext, tool: string): ConnectionGrant {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', `${tool} is used through a person's own connection only`)
  return ctx.connection
}

export function throughConnection(grant: ConnectionGrant): ArtefactCaller {
  return {
    userId: grant.userId, by: { userId: grant.userId, viaConnection: grant.name }, grant, own: null,
    standing: owner => grantStanding(grant, owner),
  }
}

/** A run's own place: its project, or its person for their own space, whose artefact is their status update. */
async function placeOfRun({ claims }: RunCaller, userId: string): Promise<ArtefactOwner | null> {
  if (claims.projectId) return (await isSpaceProject(claims.projectId)) ? { kind: 'person', id: userId } : { kind: 'project', id: claims.projectId }
  return isOwnStorageChat(claims) ? { kind: 'person', id: userId } : null
}

/** Whether what this run is told of its person's own is read by that person alone: the rule for their memory. */
async function theirsAlone({ claims }: RunCaller, userId: string): Promise<boolean> {
  const session = await prisma.agentSession.findUnique({
    where: { id: claims.sessionId }, select: { conversationId: true, primaryOwnerType: true, primaryOwnerId: true },
  })
  return session !== null && sessionMayUseMemory(session, userId)
}

async function fromRun(ctx: RunCaller, tool: string, runId: unknown, use: 'read' | 'write'): Promise<ArtefactCaller> {
  const { claims } = ctx
  if (typeof runId !== 'string' || !runId) throw new ControlPlaneError('invalid', `${tool} needs the run it is called from, which this site did not say`)
  // The site leaves these out of such a run's list; refused here too, so no other caller gets round it.
  if (claims.permissions.neverTools.includes(tool)) throw new ControlPlaneError('forbidden', `${tool} is not available for this agent`)
  if (use === 'write' && !capabilityWrites(claims.permissions)) throw new ControlPlaneError('forbidden', `${tool}: this run only reads. Nothing was published.`)
  if (!(await runOfCapability(claims, runId))) throw new ControlPlaneError('forbidden', `${tool} names a run that is not this one`)
  const { userId } = await actingPerson(ctx, tool)
  const own = await placeOfRun(ctx, userId)
  if (!own) throw new ControlPlaneError('not_found', `${tool}: this run works in no project`)
  if (own.kind === 'person' && !(await theirsAlone(ctx, userId))) {
    throw new ControlPlaneError('forbidden', `${tool}: a person's own status update is for them alone, and others read this conversation.`)
  }
  return {
    userId, by: { userId, agentId: claims.agentId }, grant: null, own,
    standing: async owner => (owner.kind === own.kind && owner.id === own.id ? standingAt(owner, userId) : 'none'),
  }
}

export async function artefactCaller(ctx: CallerContext, tool: string, runId: unknown, use: 'read' | 'write'): Promise<ArtefactCaller> {
  if (ctx.kind === 'connection') return throughConnection(ctx.connection)
  if (ctx.kind === 'run') return fromRun(ctx, tool, runId, use)
  throw new ControlPlaneError('forbidden', `${tool} is for an agent's run or a person's own connection`)
}

/** The place meant: a run's own, or the project a connection names, and with none its person's. */
export async function requirePlace(
  caller: ArtefactCaller, tool: string, projectId: string | undefined, use: 'read' | 'write', of: 'artefacts' | 'status',
): Promise<ArtefactOwner> {
  const owner: ArtefactOwner = caller.own ?? (projectId === undefined ? { kind: 'person', id: caller.userId } : { kind: 'project', id: projectId })
  const standing = await caller.standing(owner)
  if (standing === 'none') {
    throw owner.kind === 'person'
      ? new ControlPlaneError('forbidden', `${tool}: this connection is limited to some projects, and a person's own status update covers all of theirs. Give projectId (--project-id from the command line).`)
      : new ControlPlaneError('not_found', caller.grant ? `${tool}: no project by that id whose work this connection can see.` : `${tool}: the person this run works for can't see this project's work.`)
  }
  if (owner.kind === 'person' && of === 'artefacts') {
    throw new ControlPlaneError('invalid', `${tool}: a person's own space keeps no artefacts, only their status update (read_status, write_status).`)
  }
  if (owner.kind === 'project' && await isSpaceProject(owner.id)) {
    throw new ControlPlaneError('invalid', `${tool}: that is the person's own space, which keeps no artefacts. Its status update is the person's own: leave projectId out of read_status and write_status.`)
  }
  if (use === 'write' && standing !== 'works') throw new ControlPlaneError('forbidden', `${tool}: ${CLOSED_REFUSAL}`)
  return owner
}
