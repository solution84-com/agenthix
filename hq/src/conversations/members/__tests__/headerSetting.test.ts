/** The header's read says how *Agents answer only when mentioned* is set (collaboration, section 7), after the reading rule. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { row, reader } = vi.hoisted(() => ({
  row: { value: { title: 'Checkout', status: 'ACTIVE', createdAt: new Date(0), agentsAnswerOnlyWhenMentioned: true, members: [] as unknown[] } },
  reader: vi.fn(),
}))

vi.mock('wasp/server', () => ({
  prisma: {
    conversation: { findUniqueOrThrow: async () => row.value },
    agent: { findMany: async () => [] },
  },
  HttpError: class extends Error { constructor(readonly statusCode: number, message?: string) { super(message) } },
}))
vi.mock('../../readingRule', () => ({ requireConversationReader: reader }))
vi.mock('../../../server/identity/people', () => ({ peopleByIds: async () => new Map() }))
vi.mock('../../../artefacts/operations', () => ({ getConversationArtefacts: async () => ({ artefacts: [] }) }))
vi.mock('../../attachments/reading', () => ({ conversationAttachmentsWith: async () => [] }))
vi.mock('../../attachments/operations', () => ({ linkDeps: {} }))
vi.mock('../homeView', () => ({ homeViewOf: async () => ({ kind: 'space', personId: 'sam', name: 'Sam', yours: true }) }))

import { getConversationHeader } from '../header'

beforeEach(() => {
  reader.mockReset()
  reader.mockResolvedValue({ id: 'c1', home: 'PERSON', projectId: null, taskId: null, openedById: 'sam', agentId: null })
})

describe("the header's *Agents answer only when mentioned* @SC-2278", () => {
  it('is read as it is set', async () => {
    expect((await getConversationHeader({ conversationId: 'c1' }, { user: { id: 'sam' } })).agentsAnswerOnlyWhenMentioned).toBe(true)
    row.value = { ...row.value, agentsAnswerOnlyWhenMentioned: false }
    expect((await getConversationHeader({ conversationId: 'c1' }, { user: { id: 'sam' } })).agentsAnswerOnlyWhenMentioned).toBe(false)
  })

  it('is never read for someone the reading rule refuses', async () => {
    reader.mockRejectedValue(Object.assign(new Error('Conversation not found'), { statusCode: 404 }))
    await expect(getConversationHeader({ conversationId: 'c1' }, { user: { id: 'leo' } })).rejects.toMatchObject({ statusCode: 404 })
  })
})
