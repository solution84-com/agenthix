/**
 * Which page `getConversationMessages` answers: the viewer's one timeline (store/timeline.ts), a time given as
 * `beforeSeq` and a message by its id as `before`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ readTimeline: [] as unknown[][] }))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {},
}))
vi.mock('../readingRule', () => ({ requireConversationReader: async () => ({ id: 'c1' }), readConversationAs: vi.fn(), CLOSED_WITH_ITS_PROJECT: 'x' }))
vi.mock('../store/messages', () => ({ readWaitingMessages: vi.fn() }))
vi.mock('../store/timeline', () => ({
  NOT_IN_YOUR_TIMELINE: 'That message is not in this conversation',
  inTimelineAll: vi.fn(),
  readTimeline: async (...args: unknown[]) => { calls.readTimeline.push(args); return { messages: [], hasMore: false } },
}))
vi.mock('../readMarks', () => ({ newestShownAt: vi.fn() }))
vi.mock('../../projects/membership', () => ({ projectStanding: vi.fn() }))
vi.mock('../primaryAgent', () => ({ toAgentView: vi.fn() }))
vi.mock('../access/talkingModel', () => ({ choiceValue: vi.fn(), resolveTalking: vi.fn() }))
vi.mock('../voice/availability', () => ({ loadVoiceFacts: vi.fn(), voiceStartedAt: vi.fn(), voiceView: vi.fn() }))
vi.mock('../people', () => ({ peopleOf: vi.fn() }))
const shown = vi.hoisted(() => ({ hiddenPlaces: [] }))
vi.mock('../members/reading', () => ({ viewerFilter: async () => shown }))

import { getConversationMessages } from '../conversationQueries'

const ctx = { user: { id: 'u1' } }

beforeEach(() => {
  calls.readTimeline = []
})

describe('getConversationMessages', () => {
  it('reads the viewer\'s timeline, a time given as beforeSeq and a message as before', async () => {
    await getConversationMessages({ conversationId: 'c1', beforeSeq: 1_764_000_000_000, before: 'm3', limit: 10 }, ctx)
    expect(calls.readTimeline).toEqual([['c1', { before: 'm3', beforeMs: 1_764_000_000_000, limit: 10 }, shown]])
  })

  it.each([5, '', null])('refuses a `before` of %j with 400', async before => {
    await expect(getConversationMessages({ conversationId: 'c1', before } as never, ctx)).rejects.toMatchObject({ statusCode: 400 })
    expect(calls.readTimeline).toEqual([])
  })
})
