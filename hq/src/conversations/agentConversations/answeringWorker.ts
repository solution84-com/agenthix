/**
 * The standing worker that answers in an agent conversation (the unit's agent conversations spec, *One standing
 * worker per conversation × place × agent*, *The answering worker runs as the place, with no internet access*): one
 * harness session of the asked agent, in the place's own files, reused for every follow-up there. Unlike a
 * conversation's ordinary worker (work/workers/standingWorker.ts), which is a person's chat session, its session is of
 * the type `answer`: it runs as its project (core's `runnerBoundaryMismatch`), so no person's harness home, sign-in
 * or memory is beside it, and its capability is the read-only answering one (answeringCapability.ts).
 *
 * `userId` on its row is the asking run's person, as bookkeeping (a task session's row names an admin the same way);
 * authority comes from the claims, and every read it makes is held to its one project and to that person.
 */
import { prisma } from 'wasp/server'
import type { Agent, AgentSession } from '@prisma/client'
import { ANSWERING_SESSION_TYPE, type RunDispatchPayload } from '@agenthix/core'
import { refuseRunInClosedProject } from '../../projects/closedProject'
import { siteRefusesAnswering } from './answeringSite'
import { requireOpenSession } from '../../sessions/closedSession'
import { resolvePrimaryLocation } from '../../storage/primaryLocationService'
import { runBoundary } from '../../agents/overrides/agentOverrideService'
import { chooseBoundaryRun } from '../../agents/runModel'
import { buildContext, grantTargetOf } from '../../agents/runContext'
import { resolveCapabilityClaims } from '../../server/identity/capabilityService'
import { signCapability } from '../../server/identity/tokenService'
import { runLimitsFor } from '../../agents/runLimits/runLimitsService'
import { toSeed } from '../../agents/dispatchPayloads'
import * as siteRuntimeStore from '../../sessions/siteRuntimeStore'
import { resolveSiteIdForSession } from '../../agents/dispatchSiteResolution'
import { scheduledChangeHold } from '../../sites/scheduled/runHold'
import { AnswerNotStarted } from './failures'

export type AnswerSlot = { conversationId: string; projectId: string; agentId: string }

function slotWhere({ conversationId, projectId, agentId }: AnswerSlot) {
  return { conversationId, sessionType: ANSWERING_SESSION_TYPE, primaryOwnerType: 'project' as const, primaryOwnerId: projectId, agentId, primaryWorkspaceId: null }
}

/** The slot's worker, made when there is none; two made at once make one, under the slot's lock. */
export async function answeringWorker(slot: AnswerSlot, agent: Pick<Agent, 'id' | 'name'>, personId: string): Promise<AgentSession> {
  const found = await prisma.agentSession.findFirst({ where: slotWhere(slot), orderBy: { workerGeneration: 'desc' } })
  if (found) return found
  // No person and no conversation: the place's models, never a person's own plan or sign-in (security rule 5).
  const { runtime } = await chooseBoundaryRun({ type: 'project', id: slot.projectId }, agent.id, null)
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`answer-slot:${slot.conversationId}:${slot.projectId}:${slot.agentId}`}, 0))`
    const again = await tx.agentSession.findFirst({ where: slotWhere(slot), orderBy: { workerGeneration: 'desc' } })
    if (again) return again
    return tx.agentSession.create({
      data: {
        title: `${agent.name} answering`,
        status: 'ACTIVE',
        sessionType: ANSWERING_SESSION_TYPE,
        runtime,
        metadata: { agentId: agent.id },
        userId: personId,
        agentId: agent.id,
        conversationId: slot.conversationId,
        primaryOwnerType: 'project',
        primaryOwnerId: slot.projectId,
        primaryWorkspaceId: null,
      },
    })
  })
}

/**
 * Dispatches one answering run of the worker. Refuses, starting nothing, on a site that would not hold it read-only,
 * one paused for a scheduled change, and when no model may run it, with the reason (`AnswerNotStarted`).
 * Started by an agent, so its turn limit applies; given no memory and no web-search key; never on a branch.
 */
export async function dispatchAnsweringRun(session: AgentSession, agent: Agent, personId: string, inputText: string): Promise<{ runId: string }> {
  requireOpenSession(session)
  const siteId = await resolveSiteIdForSession(session)
  const hold = await scheduledChangeHold(siteId)
  if (hold) throw new AnswerNotStarted('site_paused', hold.message)
  const primaryLoc = resolvePrimaryLocation(session)
  const boundary = await runBoundary(session)
  await refuseRunInClosedProject(boundary)
  const choice = await chooseBoundaryRun(boundary, agent.id, null)
  const claims = await resolveCapabilityClaims({ agent, session, primaryLoc, taskId: null, startedBy: 'agent', onBehalfOfUserId: personId })
  if (!claims.answering) throw new Error('an answering worker was not given the answering claim')
  const refused = await siteRefusesAnswering(claims.siteId)
  if (refused) throw new AnswerNotStarted('site_too_old', refused)
  const context = await buildContext(agent, 'chat', primaryLoc, boundary, {
    chat: { sessionContext: null }, brief: inputText, personUserId: null, startedBy: 'agent', choice,
    grantTo: grantTargetOf(claims), memoryBarred: true, ownConversation: false,
  })
  // Checked at the ask (answeringModel.ts); refused here too if that changed since, rather than failing on the site.
  if (context.credentialProblem) throw new AnswerNotStarted('no_model', context.credentialProblem)
  delete context.memory
  delete context.webSearchKey
  delete context.codeWork
  const { token: capabilityJwt } = await signCapability(claims)
  const payload: RunDispatchPayload = {
    kind: 'chat',
    startedBy: 'agent',
    capabilityJwt,
    session: toSeed(session),
    inputText,
    model: choice.model || session.model || '',
    hideUserMessage: false,
    context,
    runLimits: await runLimitsFor(boundary),
    onBehalfOfUserId: personId,
  }
  const result = await siteRuntimeStore.dispatchRun(claims.siteId, payload)
  return { runId: result.runId }
}
