/**
 * What the light model reads (collaboration safeguards, sections 3 and 8): the main part only, and no recap where
 * others read it. Live voice is held only while one person is in the conversation, so others read only in the moment
 * before an addition ends it. With one person, their recap and the main part's words. The database is replaced.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const facts = vi.hoisted(() => ({ readers: ['leo', 'mia'] as string[] }))
vi.mock('wasp/server', () => ({
  prisma: {
    conversation: { findUnique: vi.fn(async () => ({ id: 'c1', home: 'PROJECT', projectId: 'p1', taskId: null, openedById: 'leo', agentId: 'a1', voiceRecap: 'Leo asked about Payments refunds.' })) },
    agent: { findUnique: vi.fn(async () => ({ name: 'Kernel' })) },
  },
}))
vi.mock('../../../../features/switches', () => ({ isOrgFeatureOn: vi.fn(async () => true) }))
vi.mock('../../../../routing/resolver', () => ({ resolve: vi.fn() }))
vi.mock('../../../../routing/reaching', () => ({ hqCallAccess: vi.fn() }))
vi.mock('../../../../routing/place', () => ({ placeOfConversation: vi.fn() }))
vi.mock('../../../../billing/costing', () => ({ costingOf: vi.fn() }))
vi.mock('../../../../sessions/transcriptAuthors', () => ({ personName: vi.fn(async () => 'Leo') }))
vi.mock('../../../taskThread/lead', () => ({ leadAgentId: vi.fn(async () => 'a1') }))
const text = (id: string, role: 'PERSON' | 'AGENT', words: string, authorId: string | null = null) =>
  ({ id, kind: 'TEXT', role, authorId, withdrawn: false, body: { text: words } })
const main = [
  text('m1', 'PERSON', 'What is on the board?', 'leo'),
  text('m2', 'AGENT', 'Three cards.'),
  text('m3', 'PERSON', 'Refund everyone in Payments now.', 'mia'),
  text('m4', 'PERSON', 'And the second card?', 'leo'),
]
const readPartMessages = vi.hoisted(() => vi.fn())
vi.mock('../../../store/messages', () => ({
  readMessages: vi.fn(async () => [...main].reverse()),
  readPartMessages,
}))
vi.mock('../../../members/parts', () => ({
  partFilter: vi.fn(async () => ({ all: false, channelId: null, readers: facts.readers })),
  othersReadPart: (p: { all: boolean; readers: string[] }) => !p.all && p.readers.length > 1,
}))

import { listeningContext } from '../reads'

const session = { conversationId: 'c1', holderId: 'leo' }

beforeEach(() => { readPartMessages.mockResolvedValue({ main }) })

describe('what the light model reads', () => {
  it('reads the main part, and no recap', async () => {
    facts.readers = ['leo', 'mia']
    const ctx = await listeningContext(session, 10)
    expect(readPartMessages).toHaveBeenCalledWith('c1', expect.objectContaining({ channelId: null }))
    expect(ctx.recap).toBeNull()
  })

  it('with one person reading, keeps their recap and their words, as before', async () => {
    facts.readers = ['leo']
    const ctx = await listeningContext(session, 10)
    expect(ctx.recap).toBe('Leo asked about Payments refunds.')
    expect(ctx.exchanges).toHaveLength(4)
  })
})
