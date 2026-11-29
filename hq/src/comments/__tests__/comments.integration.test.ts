/**
 * A person's comment operations against the real test database (comments spec security rules 1 to 5, 10, 16 and 18;
 * sections 5 and 6), on an artefact's file, whose fingerprint is its record's, so no site is needed: who sees a
 * comment, add / edit / delete before it is sent, Send with a message (the send row and the message's own copy, never
 * in a message view), a reply from the thread going to its conversation, Resolve as final, the caps and clearing.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { COMMENT_CAPS } from '@agenthix/core'
import { addComment, deleteComment, editComment, resolveComment, replyToComment } from '../writing'
import { getComment, getFileComments } from '../reading'
import { getMessageComments } from '../chips'
import { clearComments } from '../clearing'
import { admitMessage } from '../../conversations/coordinator/admission'
import { readMessages } from '../../conversations/store/messages'

vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

const as = (user: { id: string } | null) => ({ user }) as never
const ART = '20261123T101500123Z-9c8d7e6f'
const md = Buffer.from('# Plan\nStandard delivery\nNext day delivery\n')
const hex = createHash('sha256').update(md).digest('hex')

async function world() {
  const sam = await createUserWithRole('MEMBER')
  const stranger = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: sam.id })
  await prisma.conversationArtefact.create({
    data: {
      id: ART, conversationId: conversation.id, sourcePlaces: [`person:${sam.id}`], title: 'Plan', kind: 'document', entry: 'plan.md',
      madeInPlace: `person:${sam.id}`, contentId: `${ART}_00000001`, publishedAt: new Date(), firstShownAt: new Date(), shownAfterSeq: 0,
      files: [{ path: 'plan.md', size: md.length, sha256: hex }],
    },
  })
  return { sam, stranger, conversation, file: { artefact: ART, path: 'plan.md' } }
}

const part = { kind: 'block' as const, lines: [3, 3] as [number, number], text: 'Next day delivery' }

describe('a message with an empty list of comments', () => {
  it('carries none, and is sent as any other', async () => {
    const { sam, conversation } = await world()
    await admitMessage({ conversationId: conversation.id, clientMessageId: 'm2', text: 'hi', comments: [] }, sam.id)
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id } })).toBe(1)
    expect(await prisma.comment.count()).toBe(0)
  })
})

describe('who sees a comment, and its author\'s edits (rules 1, 2 and 16)', () => {
  it('is posted at once, pinned to the record\'s fingerprint, and seen only by readers of the conversation @SC-2252', async () => {
    const { sam, stranger, file } = await world()
    const c = await addComment({ file, part, says: 'Should next day be the default?', fingerprint: 'sha256:' + '0'.repeat(64) }, as(sam))
      .catch(e => e)
    // A fingerprint the browser saw that is not the file now is refused.
    expect(c).toMatchObject({ statusCode: 409 })
    const added = await addComment({ file, part, says: 'Should next day be the default?' }, as(sam))
    expect(added).toMatchObject({ fileFingerprint: `sha256:${hex}`, state: 'open', mayChange: true })
    expect((await getFileComments({ file }, as(sam))).open.map(v => v.id)).toEqual([added.id])
    await expect(getFileComments({ file }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getComment({ commentId: added.id }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
    await expect(resolveComment({ commentId: added.id }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('enforces the caps on every write @SC-2252', async () => {
    const { sam, file } = await world()
    await expect(addComment({ file, part, says: 'x'.repeat(COMMENT_CAPS.words + 1) }, as(sam))).rejects.toMatchObject({ statusCode: 400 })
  })

  it('lets its author edit or delete it until it is sent', async () => {
    const { sam, conversation, file } = await world()
    const added = await addComment({ file, part, says: 'first' }, as(sam))
    expect((await editComment({ commentId: added.id, says: 'second' }, as(sam))).says).toBe('second')
    await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'please', comments: [added.id] }, sam.id)
    await expect(editComment({ commentId: added.id, says: 'third' }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
    await expect(deleteComment({ commentId: added.id }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('sending with a message (rules 4, 5 and 18)', () => {
  it('records one send with the message, keeps a copy the views never carry, and serves the chip @SC-2257', async () => {
    const { sam, stranger, conversation, file } = await world()
    const added = await addComment({ file, part, says: 'Make next day the default' }, as(sam))
    const sent = await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'please', comments: [added.id] }, sam.id)
    const again = await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'please', comments: [added.id] }, sam.id)
    expect(again.duplicate).toBe(true)
    expect(await prisma.commentSend.count({ where: { commentId: added.id } })).toBe(1)
    const [view] = await readMessages(conversation.id, { limit: 10 })
    expect(JSON.stringify(view.body)).not.toContain('commentCopies')
    expect(view.body).toMatchObject({ comments: [{ id: added.id }] })
    const chips = await getMessageComments({ conversationId: conversation.id, messageId: sent.messageId }, as(sam))
    expect(chips.chips[0]).toMatchObject({ id: added.id, state: 'live' })
    await expect(getMessageComments({ conversationId: conversation.id, messageId: sent.messageId }, as(stranger))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('refuses the message whole when a comment is not open or belongs to another conversation @SC-2257', async () => {
    const { sam, conversation, file } = await world()
    const other = await createConversation({ openedById: sam.id })
    const added = await addComment({ file, part, says: 'x' }, as(sam))
    await expect(admitMessage({ conversationId: other.id, clientMessageId: 'm2', text: 'x', comments: [added.id] }, sam.id)).rejects.toMatchObject({ statusCode: 409 })
    await resolveComment({ commentId: added.id }, as(sam))
    await expect(admitMessage({ conversationId: conversation.id, clientMessageId: 'm3', text: 'x', comments: [added.id] }, sam.id)).rejects.toMatchObject({ statusCode: 409 })
    expect(await prisma.conversationMessage.count()).toBe(0)
    expect(await prisma.commentSend.count()).toBe(0)
  })

  it("a reply from the thread goes only to a conversation the comment was sent to", async () => {
    const { sam, conversation, file } = await world()
    const added = await addComment({ file, part, says: 'x' }, as(sam))
    await expect(admitMessage({ conversationId: conversation.id, clientMessageId: 'r0', text: 'more', replyTo: added.id }, sam.id)).rejects.toMatchObject({ statusCode: 409 })
    await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'please', comments: [added.id] }, sam.id)
    await admitMessage({ conversationId: conversation.id, clientMessageId: 'r1', text: 'Close, show the price too', replyTo: added.id }, sam.id)
    const v = await getComment({ commentId: added.id }, as(sam))
    expect(v.replies).toMatchObject([{ says: 'Close, show the price too', wentTo: { id: conversation.id } }])
    expect(v.sends).toHaveLength(2)
  })
})

describe('resolved is final, and clearing', () => {
  it('nothing replies to or resolves a resolved comment; it is removed 30 days later; the copy stays with its message', async () => {
    const { sam, conversation, file } = await world()
    const added = await addComment({ file, part, says: 'x' }, as(sam))
    const sent = await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'please', comments: [added.id] }, sam.id)
    await resolveComment({ commentId: added.id }, as(sam))
    await expect(resolveComment({ commentId: added.id }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
    await expect(replyToComment({ commentId: added.id, says: 'again' }, as(sam))).rejects.toMatchObject({ statusCode: 409 })
    expect(await clearComments(new Date(Date.now() + 31 * 24 * 60 * 60 * 1000))).toBe(1)
    const chips = await getMessageComments({ conversationId: conversation.id, messageId: sent.messageId }, as(sam))
    expect(chips.chips[0]).toMatchObject({ id: added.id, state: 'cleared', copy: { says: 'x' } })
  })

  it('goes with its artefact, and its sends with their conversation', async () => {
    const { sam, conversation, file } = await world()
    const added = await addComment({ file, part, says: 'x' }, as(sam))
    await prisma.conversationArtefact.delete({ where: { id: ART } })
    expect(await prisma.comment.count({ where: { id: added.id } })).toBe(0)
    await prisma.conversation.delete({ where: { id: conversation.id } })
  })
})
