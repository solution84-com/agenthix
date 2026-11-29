import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { commentView } from '../views'
import type { CommentThread } from '../records'
import { accessOf, placeFile, type World } from './fixtures'

const world: World = {
  places: { sam: ['project:store'], kim: ['project:store'] },
  parts: { 'launch|': { sam: true } },
}
const access = accessOf(world)
const deps = { ...access, conversation: async () => ({ title: 'Launch plan', channelPlace: null }) }

const at = new Date('2026-11-24T09:15:02Z')
function thread(over: Partial<CommentThread> = {}): CommentThread {
  return {
    comment: {
      id: 'c1', fileKey: 'k', file: placeFile('store'), artefactId: null, attachmentId: null, sourcePlace: 'project:store',
      conversationId: null, channelId: null, byId: 'sam', at, part: { kind: 'block', lines: [14, 14], text: 'Next day' },
      fromPage: false, fileFingerprint: 'sha256:' + 'a'.repeat(64), fileVersion: null, versions: null,
      says: 'Should next day be the default?', state: 'open', resolvedById: null, resolvedAt: null, missingSince: null,
      editedAt: null, revision: 2,
    },
    replies: [{
      id: 'r1', commentId: 'c1', byUserId: null, byAgentId: 'kernel', at, says: 'Made next day the default.',
      writtenInConversationId: 'launch', writtenInChannelId: null, sentToConversationId: null, sentToChannelId: null,
      readPlaces: ['project:store'], editedAt: null,
      movedFrom: { part: { kind: 'block', lines: [12, 12], text: 'Standard delivery' }, fingerprint: null },
    }],
    sends: [{ id: 's1', commentId: 'c1', conversationId: 'launch', channelId: null, messageId: 'm1', byId: 'sam', at, replyId: null }],
    ...over,
  }
}

describe('a comment as each reader reads it @SC-2252 @SC-2253 @SC-2256 @SC-2261', () => {
  it("a reader of the conversation reads the agent's words, the send's conversation and its message", async () => {
    const v = await commentView(thread(), 'sam', true, 'same', deps)
    expect(v.replies[0].says).toBe('Made next day the default.')
    expect(v.replies[0].writtenIn).toEqual({ id: 'launch', title: 'Launch plan', channelPlace: null })
    expect(v.sends[0]).toMatchObject({ conversation: { id: 'launch' }, messageId: 'm1' })
    expect(v.toReview).toBe(true)
  })

  it("a place member outside the conversation reads none of the reply's words, and learns only that it was sent (rules 3 and 9)", async () => {
    const v = await commentView(thread(), 'kim', true, 'same', deps)
    expect(v.replies[0].says).toBeNull()
    expect(v.replies[0].writtenIn).toBeNull()
    expect(v.replies[0].movedFrom).toMatchObject({ part: { lines: [12, 12] } })
    expect(v.sends[0]).toMatchObject({ conversation: null, messageId: null })
    expect(JSON.stringify(v)).not.toContain('Launch plan')
    expect(JSON.stringify(v)).not.toContain('Made next day')
  })

  it('its author may change it only while it was never sent', async () => {
    expect((await commentView(thread(), 'sam', true, 'same', deps)).mayChange).toBe(false)
    expect((await commentView(thread({ sends: [], replies: [] }), 'sam', true, 'same', deps)).mayChange).toBe(true)
    expect((await commentView(thread({ sends: [], replies: [] }), 'kim', true, 'same', deps)).mayChange).toBe(false)
  })

  it('a resolved comment takes no reply and reads nothing to review', async () => {
    const t = thread()
    t.comment.state = 'resolved'
    t.comment.resolvedById = 'sam'
    t.comment.resolvedAt = at
    const v = await commentView(t, 'sam', true, 'same', deps)
    expect(v).toMatchObject({ mayPost: false, toReview: false, resolved: { by: 'sam' } })
  })

  it("a person's reply shows its words to everyone who sees the comment, and names where it went only to that conversation's readers", async () => {
    const t = thread({
      replies: [{
        id: 'r2', commentId: 'c1', byUserId: 'sam', byAgentId: null, at, says: 'Show the price too.',
        writtenInConversationId: null, writtenInChannelId: null, sentToConversationId: 'launch', sentToChannelId: null,
        readPlaces: [], editedAt: null, movedFrom: null,
      }],
    })
    const kim = await commentView(t, 'kim', true, 'same', deps)
    expect(kim.replies[0]).toMatchObject({ says: 'Show the price too.', wentTo: null, mayChange: false })
    const sam = await commentView(t, 'sam', true, 'same', deps)
    expect(sam.replies[0].wentTo).toMatchObject({ id: 'launch' })
    // It went to a conversation, where it was read: it stays as it is.
    expect(sam.replies[0].mayChange).toBe(false)
  })
})
