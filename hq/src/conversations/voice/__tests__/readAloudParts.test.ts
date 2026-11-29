/**
 * Read aloud on a channel's answer (collaboration safeguards, section 8; security rule 24): it speaks an answer its
 * presser may read, wherever it is, and nothing of one they may not. The one reading rule (`maySeeRecord`) decides,
 * with however many people are in the conversation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ conversationMessage: { findFirst: vi.fn() } }))
const reading = vi.hoisted(() => ({ readers: new Set<string>() }))
vi.mock('wasp/server', () => {
  class HttpError extends Error { constructor(readonly statusCode: number, message?: string) { super(message) } }
  return { HttpError, prisma: db }
})
vi.mock('../../members/reading', () => ({
  actsInHome: vi.fn(async () => true),
  maySeeRecord: vi.fn(async (_c: string, _r: unknown, userId: string) => reading.readers.has(userId)),
  peopleIn: vi.fn(async () => ['leo', 'mia']),
}))
vi.mock('../../store/messages', () => ({
  toMessageView: (row: { body: { text: string }; agentId: string }) => ({ kind: 'TEXT', body: row.body, agentId: row.agentId }),
}))

import { maySeeRecord } from '../../members/reading'
import { createListen, NOT_AN_ANSWER, readAnswer, type ListenDeps } from '../listen'

const channelAnswer = { id: 'm1', channelId: 'ch-pay', agentId: 'a1', body: { text: 'The refund failed: card expired.' } }
const ref = { id: 'c1', home: 'PROJECT' as const, projectId: 'p1', taskId: null, openedById: 'leo', agentId: 'a1' }

function listen() {
  const synthesize = vi.fn(async () => Buffer.from('sound'))
  const deps: ListenDeps = {
    reader: vi.fn(async () => ref), answer: readAnswer,
    voice: vi.fn(async () => ({ voice: { apiKey: 'k', voiceId: 'v', model: 'm', providerId: 'p' } })),
    synthesize, spent: vi.fn(), failed: vi.fn(),
  }
  return { speak: createListen(deps).speak, synthesize }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.conversationMessage.findFirst.mockResolvedValue(channelAnswer)
  // Leo and Mia are in the conversation; only Leo reads the Payments channel.
  reading.readers = new Set(['leo'])
})

describe('Read aloud on a channel\'s answer, with two people in the conversation @SC-2287', () => {
  it('is spoken to a reader of the channel, its audio the result of their own call', async () => {
    const { speak, synthesize } = listen()
    const result = await speak({ conversationId: 'c1', messageId: 'm1', part: 0 }, 'leo')
    expect(result.parts).toBe(1)
    expect(synthesize).toHaveBeenCalledWith('The refund failed: card expired.', expect.anything())
    expect(maySeeRecord).toHaveBeenCalledWith('c1', channelAnswer, 'leo')
  })

  it('is refused to a member who does not read the channel, as no answer at all, and nothing is spoken', async () => {
    const { speak, synthesize } = listen()
    await expect(speak({ conversationId: 'c1', messageId: 'm1', part: 0 }, 'mia')).rejects.toMatchObject({ statusCode: 404, message: NOT_AN_ANSWER })
    expect(synthesize).not.toHaveBeenCalled()
  })
})
