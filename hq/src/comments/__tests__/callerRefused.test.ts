/**
 * A caller who may not act is refused at every entry point before anything is read: a tool call that is not a run's,
 * and a person not signed in.
 */
import { describe, expect, it, vi } from 'vitest'

const { touched, prisma, HttpError } = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const touched = vi.fn()
  const prisma = new Proxy({}, { get: () => { touched(); throw new Error('read before the caller was checked') } })
  return { touched, prisma, HttpError }
})
vi.mock('wasp/server', () => ({ prisma, HttpError }))

import { COMMENT_TOOL_OPERATIONS } from '../toolOps'
import { getComment, getFileComments } from '../reading'
import { getMessageComments } from '../chips'
import { addComment, deleteComment, deleteCommentReply, editComment, editCommentReply, replyToComment, resolveComment } from '../writing'

const nobody = { user: null }

describe('the comment tools for a caller that is not a run @SC-2259', () => {
  it.each(Object.entries(COMMENT_TOOL_OPERATIONS))('%s refuses, reading nothing', async (name, op) => {
    const ctx = { kind: 'connection', claims: { siteId: 's', sessionId: 'x' } } as never
    await expect(op(ctx, { runId: 'r' })).rejects.toMatchObject({ code: 'forbidden', message: `${name} is for an agent's run` })
    expect(touched).not.toHaveBeenCalled()
  })
})

describe("a person's comment operations for someone not signed in @SC-2253", () => {
  const ops: [string, (a: never, c: typeof nobody) => Promise<unknown>][] = [
    ['getFileComments', getFileComments as never], ['getComment', getComment as never], ['getMessageComments', getMessageComments as never],
    ['addComment', addComment as never], ['editComment', editComment as never], ['deleteComment', deleteComment as never],
    ['resolveComment', resolveComment as never], ['replyToComment', replyToComment as never],
    ['editCommentReply', editCommentReply as never], ['deleteCommentReply', deleteCommentReply as never],
  ]
  it.each(ops)('%s answers 401 and reads nothing', async (_name, op) => {
    await expect(op({} as never, nobody)).rejects.toMatchObject({ statusCode: 401 })
    expect(touched).not.toHaveBeenCalled()
  })
})
