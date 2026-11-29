/**
 * *My agent conversations* lists only the viewer's own agent conversations of a project they can access: an outsider
 * is told the project does not exist, with nothing of its conversations read.
 */
import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const queries: unknown[] = []
  const messageQueries: unknown[] = []
  const state = {
    rows: [] as unknown[],
    asks: [] as { conversationId: string; state: string; askingAgentId: string; askedAgentId: string; createdAt: Date }[],
    last: null as null | { role: string; authorId: string | null; agentId: string | null },
  }
  const prisma = {
    agentConversation: { findMany: async (q: unknown) => { queries.push(q); return state.rows } },
    task: { findMany: async () => [{ id: 't1', number: 14, project: { key: 'QR' }, agentAskCounter: { exchanges: 4, cap: 20, stoppedAt: null } }] },
    agentAsk: { findMany: async () => state.asks },
    agent: { findMany: async () => [{ id: 'kernel', name: 'Kernel' }, { id: 'architect', name: 'Architect' }] },
    conversationMessage: { findFirst: async (q: unknown) => { messageQueries.push(q); return state.last } },
  }
  return { HttpError, prisma, queries, messageQueries, state }
})
vi.mock('wasp/server', () => ({ prisma: h.prisma, HttpError: h.HttpError }))
vi.mock('../../members/reading', () => ({ viewerFilter: async () => ({ where: () => ({ AND: [{ NOT: { sourcePlaces: { hasSome: ['project:hidden'] } } }] }) }) }))
vi.mock('../../../projects/onBehalfOfOperations', () => ({ usernames: async (ids: string[]) => new Map(ids.map(id => [id, id === 'mia' ? 'Mia Kovac' : id])) }))
vi.mock('../../../projects/membership', () => ({ projectStanding: async (_p: string, u: string) => (u === 'outsider' ? 'none' : 'works') }))

import { agentConversationIdsFor, getMyAgentConversations } from '../listing'

describe('My agent conversations', () => {
  it('refuses someone signed out, and an outsider of the project, reading nothing', async () => {
    await expect(getMyAgentConversations({ projectId: 'p' }, {})).rejects.toMatchObject({ statusCode: 401 })
    await expect(getMyAgentConversations({ projectId: 'p' }, { user: { id: 'outsider' } })).rejects.toMatchObject({ statusCode: 404 })
    expect(h.queries).toEqual([])
  })

  it('asks only for the viewer’s own, of which they are a member, in that project', async () => {
    await getMyAgentConversations({ projectId: 'p' }, { user: { id: 'mia' } })
    await agentConversationIdsFor('p', 'mia')
    for (const q of h.queries) {
      expect(q).toMatchObject({ where: { personId: 'mia', conversation: { projectId: 'p', members: { some: { personId: 'mia' } } } } })
    }
  })

  it('says who asked whom and how the newest ask stands, and who wrote the last line of the main conversation, never what it says', async () => {
    const row = (id: string) => ({ conversationId: id, askingTaskId: 't1', conversation: { title: 'Kernel on QR-14', lastMessageAt: new Date('2026-11-27T11:02:00Z') } })
    h.state.rows = [row('c1')]
    h.state.asks = [
      { conversationId: 'c1', state: 'ASKED', askingAgentId: 'kernel', askedAgentId: 'architect', createdAt: new Date('2026-11-27T11:05:00Z') },
      { conversationId: 'c1', state: 'ANSWERED', askingAgentId: 'kernel', askedAgentId: 'architect', createdAt: new Date('2026-11-27T11:00:00Z') },
    ]
    h.state.last = { role: 'AGENT', authorId: null, agentId: 'architect' }
    const [one] = await getMyAgentConversations({ projectId: 'p' }, { user: { id: 'mia' } })
    expect(one).toMatchObject({ ask: { state: 'ASKED', askingAgent: 'Kernel', askedAgent: 'Architect' }, lastBy: { kind: 'agent', name: 'Architect' } })
    expect(JSON.stringify(one)).not.toMatch(/body|text/)
    // Only the main conversation, and only what the viewer may read there: never a part.
    expect(h.messageQueries.at(-1)).toMatchObject({ where: { conversationId: 'c1', channelId: null, AND: [{ NOT: { sourcePlaces: { hasSome: ['project:hidden'] } } }] } })

    // An ask stored in a state of the held answer, removed since, reads as what became of it for the run.
    h.state.asks = [{ conversationId: 'c1', state: 'HELD', askingAgentId: 'kernel', askedAgentId: 'architect', createdAt: new Date('2026-11-27T11:05:00Z') }]
    expect((await getMyAgentConversations({ projectId: 'p' }, { user: { id: 'mia' } }))[0].ask?.state).toBe('CANCELLED')

    h.state.last = { role: 'PERSON', authorId: 'mia', agentId: null }
    h.state.asks = []
    const [two] = await getMyAgentConversations({ projectId: 'p' }, { user: { id: 'mia' } })
    expect(two).toMatchObject({ ask: null, lastBy: { kind: 'person', personId: 'mia', name: 'Mia Kovac', you: true } })
  })
})
