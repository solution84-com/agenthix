/** A message's own copy of its comments is in no message view (security rule 2): chips are read through hq again. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.hoisted(() => { process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64') })

import { toMessageView } from '../../conversations/store/messages'
import { sealJson } from '../../conversations/sealing'

describe("a message view and the message's comment copies @SC-2256", () => {
  it('carries the ids for chips and never the copy', () => {
    const body = { text: 'please', comments: [{ id: 'c1' }], commentCopies: [{ id: 'c1', says: 'secret words of a comment' }] }
    const view = toMessageView({
      id: 'm1', seq: 1, clientMessageId: 'x', role: 'PERSON', authorId: 'sam', agentId: null, kind: 'TEXT', body: sealJson(body),
      spoken: false, interrupted: false, withdrawn: null, encouragement: null, operationId: null, turnId: null, queueState: null,
      createdAt: new Date(),
    } as never)
    expect(view.body).toEqual({ text: 'please', comments: [{ id: 'c1' }] })
    expect(JSON.stringify(view)).not.toContain('secret words')
  })
})
