/**
 * *Use it here* and *Not now* on a memory note (collaboration section 9): the note's own person alone answers it, in
 * their own Private channel; *Use it here* posts what the note offered as their own share in the main conversation,
 * once, as every share is written (sharing/post.ts: labelled from memory, and no request), and only by a speaker.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  return {
    HttpError,
    rows: [] as { id: string; conversationId: string; place: string; role: string; kind: string; body: string }[],
    admitted: [] as unknown[][],
    updated: [] as { id: string; body: string }[],
    touched: 0,
    speaks: true,
  }
})

vi.mock('wasp/server', () => ({
  HttpError: h.HttpError,
  prisma: {
    $transaction: async (fn: (tx: unknown) => unknown) => fn({ $queryRaw: async () => [] }),
    conversationMessage: {
      findFirst: async ({ where }: { where: { id: string; conversationId: string; role: string; kind: string; channel: { place: string } } }) => {
        h.touched++
        const row = h.rows.find(r => r.id === where.id && r.conversationId === where.conversationId && r.role === where.role && r.kind === where.kind && r.place === where.channel.place)
        return row ? { id: row.id, body: row.body } : null
      },
      update: async ({ where, data }: { where: { id: string }; data: { body: string } }) => {
        h.updated.push({ id: where.id, body: data.body })
        const row = h.rows.find(r => r.id === where.id)!
        row.body = data.body
        return row
      },
    },
  },
}))
vi.mock('../../readingRule', () => ({
  requireConversationReader: async (conversationId: string) => {
    h.touched++
    if (conversationId !== 'c1') throw new h.HttpError(404, 'Conversation not found')
    return { id: 'c1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' }
  },
  requireConversationSpeaker: async () => {
    if (!h.speaks) throw new h.HttpError(409, 'Talking to this project needs the Member role')
    return { id: 'c1' }
  },
}))
vi.mock('../../sharing/post', () => ({
  postShareIn: async (_tx: unknown, post: unknown) => { h.admitted.push([post]); return { message: { id: 'shared1' }, duplicate: false } },
}))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { messageUpdated: () => {}, message: () => {} } }))
vi.mock('../../store/messages', () => ({ toMessageView: (row: unknown) => row }))
vi.mock('../../sealing', () => ({ openJson: (s: string) => JSON.parse(s), sealJson: (v: unknown) => JSON.stringify(v) }))

import { answerMemoryNote, NOTE_NOT_FOUND } from '../memoryNote'

const note = (state = 'offered') => JSON.stringify({ text: 'Kernel remembers: Ships on Tuesdays.', memoryNote: { state, title: 'Ships on Tuesdays', text: 'Shared from memory: Ships on Tuesdays.', itemId: 'i1' } })
const sam = { user: { id: 'sam' } }
const mia = { user: { id: 'mia' } }

beforeEach(() => {
  h.rows = [
    { id: 'n1', conversationId: 'c1', place: 'person:sam', role: 'PLATFORM', kind: 'NOTICE', body: note() },
    { id: 'line', conversationId: 'c1', place: 'person:sam', role: 'PLATFORM', kind: 'NOTICE', body: JSON.stringify({ text: 'Switched to Automatic' }) },
  ]
  h.admitted = []
  h.updated = []
  h.touched = 0
  h.speaks = true
})

describe('answerMemoryNote @SC-2286', () => {
  it('Use it here posts what the note offered as Sam\'s own message in the main conversation, and marks it used', async () => {
    expect(await answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'use' }, sam)).toEqual({ state: 'used', sharedMessageId: 'shared1' })
    expect(h.admitted).toEqual([[{ conversationId: 'c1', userId: 'sam', clientMessageId: 'memory-note:n1', text: 'Shared from memory: Ships on Tuesdays.', from: { kind: 'memory' } }]])
    expect(JSON.parse(h.rows[0]!.body).memoryNote).toMatchObject({ state: 'used', sharedMessageId: 'shared1', itemId: 'i1' })
  })

  it('a second press, or the other answer after the first, writes nothing more', async () => {
    await answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'use' }, sam)
    expect(await answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'use' }, sam)).toEqual({ state: 'used', sharedMessageId: 'shared1' })
    expect(await answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'not_now' }, sam)).toEqual({ state: 'used', sharedMessageId: 'shared1' })
    expect(h.admitted).toHaveLength(1)
    expect(h.updated).toHaveLength(1)
  })

  it('only someone who may speak shares it: a reader who may not is refused, and the note stays offered', async () => {
    h.speaks = false
    await expect(answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'use' }, sam)).rejects.toMatchObject({ statusCode: 409 })
    expect(h.admitted).toHaveLength(0)
    expect(JSON.parse(h.rows[0]!.body).memoryNote.state).toBe('offered')
  })

  it('Not now marks it declined and posts nothing', async () => {
    expect(await answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'not_now' }, sam)).toEqual({ state: 'declined', sharedMessageId: null })
    expect(h.admitted).toHaveLength(0)
  })

  it('answers someone else, another message and another conversation alike, as not found, and changes nothing', async () => {
    for (const [args, ctx] of [
      [{ conversationId: 'c1', messageId: 'n1', answer: 'use' }, mia],
      [{ conversationId: 'c1', messageId: 'line', answer: 'use' }, sam],
      [{ conversationId: 'c1', messageId: 'nope', answer: 'use' }, sam],
    ] as const) {
      await expect(answerMemoryNote(args, ctx)).rejects.toMatchObject({ statusCode: 404, message: NOTE_NOT_FOUND })
    }
    await expect(answerMemoryNote({ conversationId: 'c2', messageId: 'n1', answer: 'use' }, sam)).rejects.toMatchObject({ statusCode: 404 })
    expect(h.admitted).toHaveLength(0)
    expect(h.updated).toHaveLength(0)
  })

  it('refuses an answer that is neither', async () => {
    await expect(answerMemoryNote({ conversationId: 'c1', messageId: 'n1', answer: 'yes' as never }, sam)).rejects.toMatchObject({ statusCode: 400 })
  })
})
