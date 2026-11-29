/**
 * A mention adding an agent as a member (the unit's collaboration members: *Mentioning an agent adds it as a member,
 * as adding a person does, and it answers*). Read when a person's message is admitted, before its turn is claimed, so
 * the mention's turn finds the agent in the conversation.
 *
 * Only an agent that can answer in the conversation's home joins: in a person's space or a personal project any agent;
 * in a shared project, one assigned to it. An agent outside the project is left out (the way in is the *Add to
 * Storefront* card, which hq writes from a refused admission). Only a mention in the main conversation adds anyone:
 * everyone sees the member list, and a mention in a place's channel or a Private channel must leave no sign there.
 */
import { prisma } from 'wasp/server'
import { mentionedHandles } from '@agenthix/core'
import type { ConversationHomeRef } from '../contract'
import { addAgent } from '../members/membership'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('ConversationMentions')

/** The agents of these handles that may answer in the home, by id. */
async function agentsThatMayJoin(ref: Pick<ConversationHomeRef, 'home' | 'projectId'>, handles: readonly string[]): Promise<string[]> {
  const agents = await prisma.agent.findMany({ where: { handle: { in: [...handles] } }, select: { id: true, handle: true } })
  const order = (id: string) => handles.indexOf(agents.find(a => a.id === id)!.handle)
  const ids = agents.map(a => a.id).sort((a, b) => order(a) - order(b))
  if (ref.home === 'PERSON' || ids.length === 0) return ids
  if (!ref.projectId) return []
  const project = await prisma.project.findUnique({ where: { id: ref.projectId }, select: { personalOwnerId: true } })
  if (!project) return []
  if (project.personalOwnerId) return ids
  const assigned = await prisma.projectAgent.findMany({ where: { projectId: ref.projectId, agentId: { in: ids } }, select: { agentId: true } })
  const inProject = new Set(assigned.map(a => a.agentId))
  return ids.filter(id => inProject.has(id))
}

/** Adds every agent the text mentions that is not in the conversation and may join it, as `actorId` adds it. */
export async function joinMentionedAgents(ref: ConversationHomeRef, text: string, actorId: string, channelId: string | null): Promise<string[]> {
  if (ref.home === 'TASK' || channelId !== null) return []
  const handles = mentionedHandles(text)
  if (handles.length === 0) return []
  const members = await prisma.conversationMember.findMany({ where: { conversationId: ref.id, agentId: { not: null } }, select: { agentId: true } })
  const present = new Set([ref.agentId, ...members.map(m => m.agentId)])
  const joined: string[] = []
  for (const agentId of await agentsThatMayJoin(ref, handles)) {
    if (present.has(agentId)) continue
    try {
      await addAgent(ref.id, actorId, agentId)
      joined.push(agentId)
    } catch (err) {
      // Refused (the sender is no longer a member, the agent was removed meanwhile): the message stands, unanswered by it.
      logger.warn(`A mention did not add agent ${agentId} to conversation ${ref.id}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return joined
}
