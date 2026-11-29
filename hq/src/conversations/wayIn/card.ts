/**
 * The way-in card (the unit's collaboration spec, section 3; safeguards, section 7): written by hq when work is
 * refused because the agent is not in a project the asker works in. Written from hq's own facts at the refusal (the
 * place the words name, the asker's standing there, the agent's assignment), never from what the agent said, since
 * one press gives the agent the project.
 *
 * - Only when the asker may start work in the project (a member or an admin there, still in the organisation): an
 *   asker who cannot access it is told why in the reply, and no card names the project's agents to them.
 * - Labelled with the project, in the part of the turn that was refused, so the one rule shows it only to people who
 *   can access the project. Its words and its *Bring Ledger in* candidates name only that project and its agents.
 * - At most one per turn.
 */
import { prisma } from 'wasp/server'
import type { WayIn } from '@agenthix/core'
import type { TurnCapability } from '../contract'
import { appendMessage } from '../store/messages'
import { conversationEvents } from '../coordinator/events'
import { openJson } from '../sealing'
import { projectPlace } from '../sourcePlaces'
import { projectStanding } from '../../projects/membership'
import { placesNamed } from '../work/boundaries'
import { bringInCandidates } from '../members/agentProjects'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('ConversationWayIn')

export function storedWayInOf(body: Record<string, unknown>): WayIn | null {
  const w = body.wayIn as Partial<WayIn> | undefined
  if (!w || typeof w !== 'object' || typeof w.agentId !== 'string' || typeof w.projectId !== 'string' || typeof w.askerId !== 'string') return null
  return w as WayIn
}

export function wayInText(agentName: string, projectName: string): string {
  return `${agentName} can't access ${projectName}. Add ${agentName} to ${projectName}?`
}

/** The project the refused words name, when the refusal was only that the agent is not assigned there. */
async function refusedProject(personId: string, agentId: string, words: string): Promise<{ id: string; name: string } | null> {
  const found = await placesNamed(personId, words)
  const place = found.length === 1 ? found[0]! : null
  if (!place || place.type !== 'project') return null
  const person = await prisma.user.findUnique({ where: { id: personId }, select: { deactivatedAt: true } })
  if (!person || person.deactivatedAt !== null) return null
  if ((await projectStanding(place.id, personId)) !== 'works') return null
  const [assigned, agent] = await Promise.all([
    prisma.projectAgent.findUnique({ where: { projectId_agentId: { projectId: place.id, agentId } }, select: { agentId: true } }),
    prisma.agent.findUnique({ where: { id: agentId }, select: { id: true } }),
  ])
  if (assigned || !agent) return null
  return { id: place.id, name: place.name }
}

/** One card per turn, whatever agent or project it is about: a turn cannot fill the conversation with offers. */
async function alreadyOffered(conversationId: string, turnId: string): Promise<boolean> {
  const rows = await prisma.conversationMessage.findMany({ where: { conversationId, turnId, role: 'PLATFORM', kind: 'NOTICE' }, select: { body: true } })
  return rows.some(r => storedWayInOf(openJson<Record<string, unknown>>(r.body)) !== null)
}

/**
 * After start_work was refused for these words: the card, when the refusal was that the agent is not in a project
 * the asker works in. Null when there is none to write. Never throws: the refusal stands whatever happens here.
 */
export async function offerWayIn(capability: Pick<TurnCapability, 'conversationId' | 'turnId' | 'actingUserId' | 'home'>, agentId: string, words: string): Promise<string | null> {
  const askerId = capability.actingUserId
  if (!askerId || capability.home === 'TASK') return null
  try {
    const project = await refusedProject(askerId, agentId, words)
    if (!project) return null
    if (await alreadyOffered(capability.conversationId, capability.turnId)) return null
    const agent = await prisma.agent.findUniqueOrThrow({ where: { id: agentId }, select: { name: true } })
    const candidates = await bringInCandidates(capability.conversationId, project.id, agentId, askerId)
    const wayIn: WayIn = {
      state: 'offered', agentId, agentName: agent.name, projectId: project.id, projectName: project.name, askerId,
      bringIn: candidates.map(c => ({ agentId: c.agentId, name: c.name })),
    }
    const { message } = await appendMessage({
      conversationId: capability.conversationId, role: 'PLATFORM', kind: 'NOTICE', turnId: capability.turnId,
      body: { text: wayInText(agent.name, project.name), wayIn } as never,
      alsoFrom: [projectPlace(project.id)], onlyFrom: true,
    })
    conversationEvents.message(capability.conversationId, message)
    return message.id
  } catch (err) {
    logger.warn(`No way-in card for conversation ${capability.conversationId}: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}
