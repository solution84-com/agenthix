/**
 * The worker an artefact tool call comes from, found from the run's verified capability and hq's own records, never
 * from anything the agent says (artefacts spec section 4): the run must be this capability's and still going; its
 * session is a conversation's worker (or a task's session, whose conversation is the task's thread); its place is the
 * place the session works in; its channel is the one its operation was admitted to, else its place's channel when the
 * conversation has one, else the main conversation.
 */
import { prisma } from 'wasp/server'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { personOfRun } from '../server/controlplane/runOnBehalfOf'
import { runOfCapability } from '../server/controlplane/capabilityRun'
import { boundaryPlace } from '../conversations/sourcePlaces'
import { WRITE_TOOLS } from '../agents/toolPermissions'
import type { ArtefactWorker } from './scope'

export type CallingWorker = ArtefactWorker & {
  agentId: string
  runId: string
  sessionId: string
  /** The run's site, by its logical id: where its working copy is. */
  siteId: string
  /** The person the run is for. */
  person: string | null
  ownerType: 'user' | 'project'
  ownerId: string
  /** Whether the run may write its place's files: a run whose role only reads has `container/` read-only. */
  writes: boolean
}

/** The site's rule for a read-only mount (containerPrep.ts, `runHasWriteTools`), read from the signed capability. */
export function capabilityWrites(p: { bypassed: boolean; allowedTools: { name: string; state: string }[]; neverTools: string[] }): boolean {
  return WRITE_TOOLS.some(tool => {
    if (p.neverTools.includes(tool)) return false
    if (p.bypassed) return true
    const entry = p.allowedTools.find(perm => perm.name === tool)
    return entry?.state === 'always' || entry?.state === 'ask'
  })
}

export async function callingWorker(ctx: CallerContext, runId: unknown, tool: string): Promise<CallingWorker> {
  if (ctx.kind !== 'run') throw new ControlPlaneError('forbidden', `${tool} is for an agent's run`)
  if (typeof runId !== 'string' || !runId || runId.length > 200) {
    throw new ControlPlaneError('invalid', `${tool} needs the run it is called from, which this site did not say. Nothing was changed.`)
  }
  const { claims } = ctx
  const run = await runOfCapability(claims, runId)
  if (!run) throw new ControlPlaneError('forbidden', `${tool} names a run that is not this one. Nothing was changed.`)
  if (run.status !== 'RUNNING' && run.status !== 'PENDING') throw new ControlPlaneError('invalid', 'This run has already ended. Nothing was changed.')

  const session = await prisma.agentSession.findUnique({
    where: { id: claims.sessionId },
    select: { conversationId: true, taskId: true, sessionType: true, primaryOwnerType: true, primaryOwnerId: true },
  })
  const notInOne = new ControlPlaneError('invalid', `${tool} works only in a run for a conversation, and this run is for none. Nothing was changed.`)
  if (!session) throw notInOne
  const conversationId = session.conversationId
    ?? (session.taskId ? (await prisma.conversation.findUnique({ where: { taskId: session.taskId }, select: { id: true } }))?.id ?? null : null)
  if (!conversationId) throw notInOne
  const ownerType = session.primaryOwnerType === 'user' || session.primaryOwnerType === 'project' ? session.primaryOwnerType : null
  const place = boundaryPlace(session.primaryOwnerType, session.primaryOwnerId)
  if (!place || !ownerType || !session.primaryOwnerId) throw notInOne

  const op = await prisma.operation.findFirst({
    where: { conversationId, workerSessionId: claims.sessionId, runId }, select: { channelId: true },
  })
  const channelId = op
    ? op.channelId
    : (await prisma.conversationChannel.findUnique({ where: { conversationId_place: { conversationId, place } }, select: { id: true } }))?.id ?? null

  return {
    conversationId, channelId, place, agentId: claims.agentId, runId, sessionId: claims.sessionId, siteId: claims.siteId,
    person: await personOfRun(claims, { sessionType: session.sessionType, taskId: session.taskId }),
    ownerType, ownerId: session.primaryOwnerId, writes: capabilityWrites(claims.permissions),
  }
}

