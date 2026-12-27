/**
 * Who does a task's work for its owner (Home and Questions spec, O2): one of the project's agents, an agent outside Agenthix through a
 * person's connection ("a connected agent"), or none. Pure.
 */
export type Holder =
  | { kind: 'agent'; agentId: string }
  | { kind: 'connection'; userId: string; connectionId: string; name: string }
  | null

export type HolderColumns = {
  assignedAgentId: string | null
  assignedUserId: string | null
  assignedConnectionId: string | null
  assignedViaConnection: string | null
}

export function holderOf(t: HolderColumns): Holder {
  if (t.assignedAgentId) return { kind: 'agent', agentId: t.assignedAgentId }
  if (!t.assignedUserId || !t.assignedConnectionId) return null
  return { kind: 'connection', userId: t.assignedUserId, connectionId: t.assignedConnectionId, name: t.assignedViaConnection ?? 'A connection' }
}

/** What a connected agent said of its work goes with it (report.ts). */
const NOTHING_REPORTED = { reportedState: null, reportedWhere: null, reportedLink: null, reportedAt: null }

/** Every column each time, so that one never leaves half of another behind. */
export function columnsOf(h: Holder): HolderColumns & typeof NOTHING_REPORTED {
  return {
    ...NOTHING_REPORTED,
    assignedAgentId: h?.kind === 'agent' ? h.agentId : null,
    assignedUserId: h?.kind === 'connection' ? h.userId : null,
    assignedConnectionId: h?.kind === 'connection' ? h.connectionId : null,
    assignedViaConnection: h?.kind === 'connection' ? h.name : null,
  }
}

export function sameHolder(a: Holder, b: Holder): boolean {
  if (!a || !b) return a === b
  if (a.kind === 'agent') return b.kind === 'agent' && a.agentId === b.agentId
  return b.kind === 'connection' && a.connectionId === b.connectionId
}

/**
 * Its agent as one word, which a screen sends back with a change so that one made over a colleague's is refused: by the
 * names every list and page has, so a connection by its person and its own name.
 */
export function heldAs({ agentId, connected }: { agentId?: string | null; connected?: { userId: string; via: string } | null }): string {
  if (agentId) return `agent:${agentId}`
  return connected ? `connection:${connected.userId}:${connected.via}` : 'none'
}
