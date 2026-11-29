/**
 * What a conversation's socket events carry (the unit's collaboration spec, section 5;
 * safeguards, section 5, rule 21): a message in its timeline form, the part a turn or an operation is in, and a count
 * of outstanding work only of what its receiver may see. Mia cannot access Payments; Sam can.
 */
import { describe, expect, it, vi } from 'vitest'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

const ops = vi.hoisted(() => [
  { id: 'op-main', state: 'RUNNING', sourcePlaces: [] as string[], channelId: null as string | null },
  { id: 'op-pay', state: 'RUNNING', sourcePlaces: ['project:payments'], channelId: 'payments' },
  { id: 'op-pay2', state: 'QUEUED', sourcePlaces: ['project:payments'], channelId: 'payments' },
])
vi.mock('wasp/server', () => ({
  prisma: {
    operation: {
      findUnique: async ({ where }: { where: { id: string } }) => ops.find(o => o.id === where.id) ?? null,
      findMany: async () => ops,
    },
    conversationSegment: { findMany: async () => [] },
    conversationMessage: {
      findFirst: async ({ where }: { where: { turnId: string } }) => ({ channelId: where.turnId === 'turn-pay' ? 'payments' : null }),
    },
  },
}))
vi.mock('../../members/reading', async () => {
  const { filterFrom } = await vi.importActual<typeof import('../../members/reading')>('../../members/reading')
  const used = new Set(['project:payments'])
  const channels = new Map([['payments', 'project:payments']])
  return {
    viewerFilter: async (_c: string, userId: string) => filterFrom(used, new Set(userId === 'sam' ? ['project:payments'] : []), channels),
  }
})

import { shownAs } from '../timelineEvents'
import { CONVERSATION_SOCKET } from '../../../shared/conversations/protocol'

const message = {
  id: 'm1', seq: 7, channelId: 'payments', clientMessageId: null, role: 'AGENT', authorId: null, agentId: 'kernel', kind: 'TEXT',
  body: { text: 'hi' }, spoken: false, interrupted: false, withdrawn: false, encouragement: false, operationId: null, turnId: null,
  queueState: null, createdAt: '2026-11-26T09:00:00.000Z',
} as ConversationMessageView

describe('a socket event @SC-2281', () => {
  it('carries a message with its time as its number, never its part\'s own', async () => {
    const shown = await shownAs('conv', CONVERSATION_SOCKET.message, { conversationId: 'conv', message })
    const sent = (await shown!('mia')) as { message: ConversationMessageView }
    expect(sent.message.seq).toBe(Date.parse('2026-11-26T09:00:00.000Z'))
    expect(sent.message.channelId).toBe('payments')
  })

  it('carries the channel a running turn answers in, and nothing for the main conversation\'s', async () => {
    const delta = { conversationId: 'conv', turnId: 'turn-pay', offset: 0, text: 'x' }
    await expect((await shownAs('conv', CONVERSATION_SOCKET.delta, delta))!('sam')).resolves.toEqual({ ...delta, channelId: 'payments' })
    await expect(shownAs('conv', CONVERSATION_SOCKET.turn, { conversationId: 'conv', turnId: 'turn-main', state: 'RUNNING' })).resolves.toBeNull()
  })

  it('counts outstanding work for each receiver only of what they may see', async () => {
    const event = { conversationId: 'conv', operationId: 'op-main', state: 'RUNNING', title: 'T', outstanding: 3 }
    const shown = await shownAs('conv', CONVERSATION_SOCKET.operation, event)
    await expect(shown!('mia')).resolves.toEqual({ ...event, outstanding: 1 })
    await expect(shown!('sam')).resolves.toEqual({ ...event, outstanding: 3 })
  })

  it('carries an operation\'s channel', async () => {
    const event = { conversationId: 'conv', operationId: 'op-pay', state: 'RUNNING', title: 'T' }
    await expect((await shownAs('conv', CONVERSATION_SOCKET.operation, event))!('sam')).resolves.toEqual({ ...event, channelId: 'payments' })
  })

  it('leaves every other event as it is', async () => {
    await expect(shownAs('conv', CONVERSATION_SOCKET.artefact, { conversationId: 'conv', artefactId: 'a' })).resolves.toBeNull()
  })
})
