import type { ConversationAgentView } from '../../shared/conversations/protocol'

/** The agents whose name, handle or role holds the search text, in the order the server gave them. */
export function filterAgents(agents: ConversationAgentView[], query: string): ConversationAgentView[] {
  const q = query.trim().toLowerCase()
  if (q === '') return agents
  return agents.filter(a => [a.name, a.handle, a.role ?? ''].some(part => part.toLowerCase().includes(q)))
}

/**
 * Where an agent works, for the picker (collaboration, section 3): "Agent · Storefront, Payments", naming only the
 * projects the viewer can access, or "Agent · no project of yours"; null when hq did not say (before 1.7).
 */
export function agentWhereWords(agent: Pick<ConversationAgentView, 'projects'>): string | null {
  if (!agent.projects) return null
  return agent.projects.length === 0 ? 'Agent · no project of yours' : `Agent · ${agent.projects.map(p => p.name).join(', ')}`
}
