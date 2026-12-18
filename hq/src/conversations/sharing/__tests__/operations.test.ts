/**
 * The share itself (security rule 6): refused when the preview no longer holds, and written as the sharer's own
 * message of the main conversation from the words and the label alone, as no request. The records are in memory.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({ appended: [] as Array<Record<string, unknown>>, key: 'k1', keyUnderLock: null as string | null, memberStill: true }))
vi.mock('wasp/server', () => {
  const tx = {
    $queryRaw: async () => [],
    conversationMessage: { findFirst: async () => ({ id: 'answer' }) },
    conversationMember: { findFirst: async () => (s.memberStill ? { id: 'm' } : null) },
  }
  return {
    HttpError: class extends Error { constructor(public statusCode: number, message?: string) { super(message) } },
    prisma: { conversationMessage: { findUnique: async () => null }, $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) },
  }
})
vi.mock('../../readingRule', () => ({ requireConversationReader: async (id: string) => ({ id, home: 'PROJECT' }), requireConversationSpeaker: async (id: string) => ({ id, home: 'PROJECT' }) }))
vi.mock('../../store/messages', () => ({
  appendMessageIn: async (_tx: unknown, input: Record<string, unknown>) => { s.appended.push(input); return { message: { id: 'shared', createdAt: new Date(5).toISOString() }, duplicate: false } },
}))
vi.mock('../../store/timeline', () => ({ inTimeline: () => ({ seq: 5 }) }))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: () => {} } }))
vi.mock('../shareSource', () => ({
  SHARE_NOT_FOUND: 'not found',
  shareSourceFor: async () => ({ record: { id: 'answer' }, text: 'Refund 4411', from: { kind: 'project', name: 'Payments' }, places: ['project:payments'], filesLeftOut: 1 }),
  previewOf: async () => ({ text: 'Refund 4411', from: { kind: 'project', name: 'Payments' }, cannotAccess: [], filesLeftOut: 1, previewKey: s.key }),
  cannotAccessOf: async () => [],
  previewKeyOf: () => s.keyUnderLock ?? s.key,
}))

import { shareConversationMessage, PREVIEW_CHANGED } from '../operations'

const sam = { user: { id: 'sam' } }
const args = { conversationId: 'conv', messageId: 'answer', previewKey: 'k1', clientMessageId: 'c1' }
beforeEach(() => { s.appended.length = 0; s.key = 'k1'; s.keyUnderLock = null; s.memberStill = true })

describe('the share @SC-2283', () => {
  it('is refused with nothing written when the preview no longer holds', async () => {
    s.key = 'k2'
    await expect(shareConversationMessage(args, sam)).rejects.toMatchObject({ statusCode: 409, message: PREVIEW_CHANGED })
    expect(s.appended).toEqual([])
  })

  it('is refused with nothing written when the preview stops holding before the lock is taken', async () => {
    s.keyUnderLock = 'k2'
    await expect(shareConversationMessage(args, sam)).rejects.toMatchObject({ statusCode: 409, message: PREVIEW_CHANGED })
    expect(s.appended).toEqual([])
  })

  it('is Sam\'s own message of the main conversation, of the words and the label only, and no request', async () => {
    expect(await shareConversationMessage(args, sam)).toEqual({ messageId: 'shared', seq: 5, duplicate: false })
    expect(s.appended).toEqual([{
      conversationId: 'conv', role: 'PERSON', kind: 'TEXT', body: { text: 'Refund 4411', sharedFrom: { kind: 'project', name: 'Payments' } },
      authorId: 'sam', clientMessageId: 'c1', queueState: 'TAKEN', channelId: null,
    }])
  })

  it('posts Sam\'s edit, and refuses an empty one', async () => {
    await shareConversationMessage({ ...args, text: '  A refund was paid twice ' }, sam)
    expect((s.appended[0]!.body as { text: string }).text).toBe('A refund was paid twice')
    await expect(shareConversationMessage({ ...args, clientMessageId: 'c2', text: ' ' }, sam)).rejects.toMatchObject({ statusCode: 400 })
  })

  it('is refused when Sam left the conversation between the preview and the write', async () => {
    s.memberStill = false
    await expect(shareConversationMessage(args, sam)).rejects.toMatchObject({ statusCode: 404 })
  })
})
