/**
 * The agent picker's and the refused admission's facts about where agents work (the unit's collaboration spec,
 * section 3):
 *
 * - **The picker names each agent's projects**, only those the viewer can access (a member of it, a Viewer included,
 *   as `canAccessPlace` reads it); an agent with none of theirs gets an empty list, which the screen says as "no
 *   project of yours". A personal project is never named: it is its person's own space.
 * - ***Bring Ledger in*:** when an agent is refused work in a project it is not assigned to, the agents that are
 *   assigned there and could be brought in instead, given only to an asker who can access that project, so the offer
 *   tells nobody which agents work in a project they cannot see. hq computes it from the refused admission, never from
 *   an agent's words; the card that shows it is written with the other lines hq writes.
 */
import { prisma } from 'wasp/server'

export type AgentProjects = Map<string, { projectId: string; name: string }[]>

/** The projects of each of these agents that the viewer can access, by name. */
export async function agentProjectsFor(agentIds: readonly string[], viewerId: string): Promise<AgentProjects> {
  const byAgent: AgentProjects = new Map(agentIds.map(id => [id, []]))
  if (agentIds.length === 0) return byAgent
  const rows = await prisma.projectAgent.findMany({
    where: { agentId: { in: [...agentIds] }, project: { personalOwnerId: null, members: { some: { userId: viewerId } } } },
    select: { agentId: true, project: { select: { id: true, name: true } } },
  })
  for (const row of rows) byAgent.get(row.agentId)?.push({ projectId: row.project.id, name: row.project.name })
  for (const list of byAgent.values()) list.sort((a, b) => a.name.localeCompare(b.name))
  return byAgent
}

export type BringInCandidate = { agentId: string; name: string; inConversation: boolean }

/**
 * The agents that could do the work in this project instead of `refusedAgentId`: assigned there, other than it, the
 * conversation's own agents first. Empty when the asker cannot access the project, so nothing is said of it.
 */
export async function bringInCandidates(conversationId: string, projectId: string, refusedAgentId: string, askerId: string): Promise<BringInCandidate[]> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, personalOwnerId: null, members: { some: { userId: askerId } } }, select: { id: true },
  })
  if (!project) return []
  const [assigned, members, conversation] = await Promise.all([
    prisma.projectAgent.findMany({ where: { projectId, agentId: { not: refusedAgentId } }, select: { agent: { select: { id: true, name: true } } } }),
    prisma.conversationMember.findMany({ where: { conversationId, agentId: { not: null } }, select: { agentId: true } }),
    prisma.conversation.findUnique({ where: { id: conversationId }, select: { agentId: true } }),
  ])
  const inIt = new Set([...members.map(m => m.agentId!), ...(conversation?.agentId ? [conversation.agentId] : [])])
  return assigned
    .map(({ agent }) => ({ agentId: agent.id, name: agent.name, inConversation: inIt.has(agent.id) }))
    .sort((a, b) => Number(b.inConversation) - Number(a.inConversation) || a.name.localeCompare(b.name))
}
