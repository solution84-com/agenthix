/**
 * The authority one turn acts with (adr-0082, conversation layer spec, Tool execution contract): minted for the
 * author of the message the turn answers, in the place the turn acts in (turnPlace.ts: the home, or the asker's own
 * space where they cannot act in the home), and never stored.
 *
 * Its tool permissions are the agent's in that place, as a run's are: the agent's own with the place's boundary
 * narrowing on top, the strictest level winning (`runPermissions`, the resolution a run's capability is minted
 * from). Its person is checked here as they stand now, and again by the tool entry at every call (adr-0101).
 */
import { prisma } from 'wasp/server'
import { CAPABILITY_TTL_SECONDS, type CapabilityEffectivePermissions } from '@agenthix/core'
import { runPermissions, type OverrideBoundary } from '../../agents/overrides/agentOverrideService'
import { capabilityPermissions } from '../../agents/permissions/effectivePermissions'
import { withheldComputerTools } from '../../computers/settings'
import { projectStanding } from '../../projects/membership'
import { ControlPlaneError } from '../../server/controlplane/types'
import type { ConversationHomeRef, MintTurnCapability, TurnCapability } from '../contract'
import { stillInConversation } from '../members/standing'
import { turnPlaceFor, type TurnPlace } from './turnPlace'

/** As long as a run's capability lives; a turn that outlasts it is refused its next tool call. */
export const TURN_CAPABILITY_TTL_MS = CAPABILITY_TTL_SECONDS * 1000

async function readerOf(conversation: ConversationHomeRef): Promise<string | null> {
  if (conversation.home !== 'TASK') return conversation.openedById
  if (!conversation.taskId) return null
  const task = await prisma.task.findUnique({ where: { id: conversation.taskId }, select: { onBehalfOfUserId: true } })
  return task?.onBehalfOfUserId ?? null
}

/** The person as they are now: still in the organisation, their role, and able to act in the turn's place. */
async function personInPlace(userId: string, conversation: ConversationHomeRef, place: TurnPlace) {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { deactivatedAt: true, settings: { select: { role: true } } },
  })
  if (!row || row.deactivatedAt !== null) {
    throw new ControlPlaneError('forbidden', 'The person this turn would act for is no longer in the organisation')
  }
  if (!(await stillInConversation(conversation.id, userId))) {
    throw new ControlPlaneError('forbidden', 'The person this turn would act for is no longer in the conversation')
  }
  // A person's own space is acted in for that person alone: a turn in someone else's is never minted (turnPlace.ts).
  if (place.home === 'PERSON' && place.boundary.id !== userId) {
    throw new ControlPlaneError('forbidden', "A conversation in a person's own space acts for that person alone")
  }
  if (place.projectId !== null && (await projectStanding(place.projectId, userId)) === 'none') {
    throw new ControlPlaneError('forbidden', "The person this turn would act for is not a member of the conversation's project")
  }
  return { role: row.settings?.role ?? null }
}

/** The agent's tool permissions in a boundary, shaped as a run's capability carries them. */
export async function permissionsOf(agentId: string, boundary: OverrideBoundary): Promise<CapabilityEffectivePermissions> {
  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    select: { id: true, approval: true, allowedTools: true, allowedBashPatterns: true },
  })
  if (!agent) throw new ControlPlaneError('not_found', "This conversation's agent no longer exists")
  // The work a turn starts may be in a project wherever the turn is, so only the organisation's switch withholds here.
  return capabilityPermissions(await runPermissions(agent, boundary), undefined, await withheldComputerTools())
}

/**
 * Whom a report reads as (the unit's collaboration safeguards, section 7): the person whose work it reports, while
 * they are still in the conversation; null otherwise, and the report reads as before.
 */
async function reportReader(conversation: ConversationHomeRef, reportForUserId: string | undefined): Promise<string | null> {
  if (!reportForUserId || conversation.home === 'TASK') return null
  return (await stillInConversation(conversation.id, reportForUserId)) ? reportForUserId : null
}

export const mintTurnCapability: MintTurnCapability = async ({ conversation, turnId, agentId, actingUserId, trigger, continuationDepth, reportForUserId }) => {
  const reportsTo = actingUserId === null && trigger === 'REPORT' ? await reportReader(conversation, reportForUserId) : null
  // A report for someone reads in the place they act in: the home, or their own space where they cannot act in it.
  const place = await turnPlaceFor(conversation, actingUserId ?? reportsTo)
  const { role } = actingUserId ? await personInPlace(actingUserId, conversation, place) : { role: null }
  // A turn that answers no one reads as the person its report is for; else as the conversation's one reader; in a
  // task's thread, as the person the task is for, whose work it is.
  const readerUserId = actingUserId === null ? reportsTo ?? await readerOf(conversation) : null
  const capability: TurnCapability = {
    conversationId: conversation.id,
    turnId,
    agentId,
    // The place the turn acts in: the home, or the asker's own space where they cannot act in the home (turnPlace.ts).
    home: place.home,
    projectId: place.projectId,
    taskId: place.taskId,
    actingUserId,
    readerUserId,
    trigger: trigger ?? 'MESSAGE',
    ...(trigger === 'CONTINUATION' ? { continuationDepth: continuationDepth ?? 0 } : {}),
    role,
    permissions: await permissionsOf(agentId, place.boundary),
    expiresAt: Date.now() + TURN_CAPABILITY_TTL_MS,
  }
  return capability
}
