/**
 * The comment tools' hq side against the real test database (comments spec security rules 6, 7 and 8; the agent's
 * side, section 2): an id not sent to the calling worker's conversation is answered exactly as an unknown one; a
 * resolved comment and an over-long reply post nothing; the same call again changes nothing; a move on an artefact is
 * accepted only after this run listed the comment and published a change, with the quote read from the published file.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createSession, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import * as fakeRuntime from '../../test/fakes/siteRuntimeStore'
import { commentsListOp, commentsReplyOp } from '../toolOps'
import { addComment, resolveComment } from '../writing'
import { admitMessage } from '../../conversations/coordinator/admission'
import { writeConversationFile } from '../../storage/conversationStore'
import { forgetBaselines, noteShown } from '../baseline'
import { findComment } from '../records'

const SITE = 'site-1'
const ART = '20261123T101500123Z-9c8d7e6f'
const as = (user: { id: string }) => ({ user }) as never
const v1 = Buffer.from('# Plan\nStandard delivery\nNext day delivery\n')
const v2 = Buffer.from('# Plan\nNext day delivery · the default\nStandard delivery\n')
const hex = (b: Buffer) => createHash('sha256').update(b).digest('hex')

async function publish(conversationId: string, bytes: Buffer, n: number) {
  const contentId = `${ART}_0000000${n}`
  await writeConversationFile({ conversationId, kind: 'artefact', itemId: contentId }, 'plan.md', bytes)
  await prisma.conversationArtefact.update({ where: { id: ART }, data: { contentId, files: [{ path: 'plan.md', size: bytes.length, sha256: hex(bytes) }] } })
}

async function world() {
  forgetBaselines()
  const person = await createUserWithRole('MEMBER')
  const conversation = await createConversation({ openedById: person.id })
  await prisma.conversationArtefact.create({
    data: {
      id: ART, conversationId: conversation.id, sourcePlaces: [`person:${person.id}`], title: 'Plan', kind: 'document', entry: 'plan.md',
      madeInPlace: `person:${person.id}`, publishedAt: new Date(), firstShownAt: new Date(), shownAfterSeq: 0,
    },
  })
  await publish(conversation.id, v1, 1)
  const session = await createSession({ userId: person.id, conversationId: conversation.id, primaryOwnerType: 'user', primaryOwnerId: person.id })
  fakeRuntime.addRun(SITE, { id: 'run-1', sessionId: session.id, taskId: null, status: 'RUNNING' } as never)
  const ctx = {
    kind: 'run',
    claims: {
      siteId: SITE, sessionId: session.id, taskId: null, projectId: null, agentId: session.agentId, userId: person.id, startedBy: 'person',
      permissions: { bypassed: false, neverTools: [], allowedBashPatterns: [], allowedTools: [] },
    },
  } as never
  const comment = await addComment({ file: { artefact: ART, path: 'plan.md' }, part: { kind: 'block', lines: [3, 3], text: 'Next day delivery' }, says: 'Make next day the default' }, as(person))
  return { person, conversation, ctx, comment }
}

const send = (conversationId: string, userId: string, id: string, clientMessageId = 'm1') =>
  admitMessage({ conversationId, clientMessageId, text: 'please', comments: [id] }, userId)

describe('the comment tools see only what was sent to their conversation (rule 6) @SC-2259', () => {
  it('an unsent comment is answered exactly as an unknown id, and is not listed', async () => {
    const { ctx, comment } = await world()
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Done.' })).toEqual({ answer: 'not found' })
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: '20261123T101500123Z-00000000', words: 'Done.' })).toEqual({ answer: 'not found' })
    expect((await commentsListOp(ctx, { runId: 'run-1' })).comments).toEqual([])
    expect(await prisma.commentReply.count()).toBe(0)
  })

  it('a sent one is listed as waiting, until this conversation\'s agent replies', async () => {
    const { ctx, conversation, person, comment } = await world()
    await send(conversation.id, person.id, comment.id)
    expect((await commentsListOp(ctx, { runId: 'run-1' })).comments.map(c => c.id)).toEqual([comment.id])
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Looking.' })).toEqual({ answer: 'replied' })
    expect((await commentsListOp(ctx, { runId: 'run-1' })).comments).toEqual([])
    expect((await commentsListOp(ctx, { runId: 'run-1', state: 'open' })).comments).toHaveLength(1)
  })
})

describe('a reply (rule 7)', () => {
  it('posts nothing on a resolved comment or over 500 characters, and the same call again changes nothing', async () => {
    const { ctx, conversation, person, comment } = await world()
    await send(conversation.id, person.id, comment.id)
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'x'.repeat(501) })).toEqual({ answer: 'too long' })
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Done.' })).toEqual({ answer: 'replied' })
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Done.' })).toEqual({ answer: 'replied' })
    expect(await prisma.commentReply.count()).toBe(1)
    await resolveComment({ commentId: comment.id }, as(person))
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'More.' })).toEqual({ answer: 'resolved' })
  })

  it('moves the comment only after this run listed it and published a change; the quote is the published file\'s (rule 8) @SC-2260', async () => {
    const { ctx, conversation, person, comment } = await world()
    await send(conversation.id, person.id, comment.id)
    const part = { kind: 'block', lines: [2, 2], text: 'anything the agent says' }
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Moved.', part })).toMatchObject({ answer: 'part refused' })
    await commentsListOp(ctx, { runId: 'run-1' })
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Moved.', part })).toMatchObject({ answer: 'part refused', reason: 'publish the artefact first' })
    await publish(conversation.id, v2, 2)
    noteShown('run-1', ART)
    const moved = await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Made next day the default.', part })
    expect(moved).toEqual({ answer: 'replied and moved', part: { kind: 'block', lines: [2, 2], text: 'Next day delivery · the default' }, fingerprint: `sha256:${hex(v2)}` })
    const row = await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })
    expect(row.fileFingerprint).toBe(`sha256:${hex(v2)}`)
  })
})

describe("a move to a part the file's view cannot point at (check 2)", () => {
  // An agent once moved a page's comment as lines of its HTML, and the comment then read as markup, with no pin.
  it("on a page is refused for its source lines with words the agent can act on, storing nothing, and taken for an element", async () => {
    const { ctx, conversation, person } = await world()
    const page1 = Buffer.from('<!doctype html>\n<main>\n<h1>Faster checkout, one page.</h1>\n</main>\n')
    const page2 = Buffer.from('<!doctype html>\n<main>\n<h1>One-page <span class="accent">checkout.</span></h1>\n</main>\n')
    const put = async (bytes: Buffer, n: number) => {
      const contentId = `${ART}_0000001${n}`
      await writeConversationFile({ conversationId: conversation.id, kind: 'artefact', itemId: contentId }, 'index.html', bytes)
      await prisma.conversationArtefact.update({ where: { id: ART }, data: { kind: 'page', entry: 'index.html', contentId, files: [{ path: 'index.html', size: bytes.length, sha256: hex(bytes) }] } })
    }
    await put(page1, 1)
    const comment = await addComment({
      file: { artefact: ART, path: 'index.html' },
      part: { kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > h1:nth-of-type(1)', text: 'Faster checkout, one page.' },
      says: 'Make the headline shorter',
    }, as(person))
    await send(conversation.id, person.id, comment.id)
    await commentsListOp(ctx, { runId: 'run-1' })
    await put(page2, 2)
    noteShown('run-1', ART)
    const before = await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Shortened the h1.', part: { kind: 'lines', lines: [3, 3] } }))
      .toEqual({ answer: 'part refused', reason: 'this file is drawn as a page, where a comment can be moved only to a part of kind "element" or "area"; give that, or leave the part out' })
    expect(await prisma.commentReply.count({ where: { commentId: comment.id } })).toBe(0)
    const after = await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })
    expect(after.part).toEqual(before.part)
    expect(after.fileFingerprint).toBe(before.fileFingerprint)
    // To the element, it moves: its text read from the published page's source, never from the agent (the owner's walk, 28 Nov).
    const element = { kind: 'element', element: 'main > h1', text: 'anything the agent says' }
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Shortened the h1.', part: element })).toEqual({
      answer: 'replied and moved', part: { kind: 'element', element: 'main > h1', text: 'One-page checkout.', line: 3 }, fingerprint: `sha256:${hex(page2)}`,
    })
    expect((await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).fileFingerprint).toBe(`sha256:${hex(page2)}`)
    expect(await prisma.commentReply.count({ where: { commentId: comment.id } })).toBe(1)
  })
})

describe("a reply saying the agent's change removed the part (the owner's walk, 28 Nov)", () => {
  it('unpins the comment at once, keeping what it pointed at, only after this run listed it and published a change', async () => {
    const { ctx, conversation, person } = await world()
    const page1 = Buffer.from('<!doctype html>\n<main>\n<h1>Storefront 2.0</h1>\n<p>Checkout is faster: one tap with saved cards.</p>\n<p>Try it when it goes live on launch day.</p>\n</main>\n')
    const page2 = Buffer.from('<!doctype html>\n<main>\n<h1>Storefront 2.0</h1>\n<p>Try it when it goes live on launch day.</p>\n</main>\n')
    const put = async (bytes: Buffer, n: number) => {
      const contentId = `${ART}_0000002${n}`
      await writeConversationFile({ conversationId: conversation.id, kind: 'artefact', itemId: contentId }, 'index.html', bytes)
      await prisma.conversationArtefact.update({ where: { id: ART }, data: { kind: 'page', entry: 'index.html', contentId, files: [{ path: 'index.html', size: bytes.length, sha256: hex(bytes) }] } })
    }
    await put(page1, 1)
    const part = { kind: 'element', element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > p:nth-of-type(1)', text: 'Checkout is faster: one tap with saved cards.' } as const
    const comment = await addComment({ file: { artefact: ART, path: 'index.html' }, part, says: 'Remove this line' }, as(person))
    await send(conversation.id, person.id, comment.id)
    const removed = { kind: 'removed' }
    // Not listed in this run yet: refused, nothing stored.
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Removed the line.', part: removed }))
      .toEqual({ answer: 'part refused', reason: expect.stringContaining('comments_list') })
    await commentsListOp(ctx, { runId: 'run-1' })
    noteShown('run-1', ART)
    // Listed, but the page has not changed: refused.
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Removed the line.', part: removed }))
      .toEqual({ answer: 'part refused', reason: 'the file has not changed since you received the comment' })
    expect(await prisma.commentReply.count({ where: { commentId: comment.id } })).toBe(0)

    await put(page2, 2)
    const fingerprint = `sha256:${hex(page2)}`
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Removed the line.', part: removed })).toEqual({ answer: 'replied and unpinned', fingerprint })
    // The same call again changes nothing, and answers the same.
    expect(await commentsReplyOp(ctx, { runId: 'run-1', id: comment.id, words: 'Removed the line.', part: removed })).toEqual({ answer: 'replied and unpinned', fingerprint })
    expect(await prisma.commentReply.count({ where: { commentId: comment.id } })).toBe(1)

    const stored = await findComment(comment.id)
    expect(stored).toMatchObject({ removed: true, fileFingerprint: fingerprint, part: { kind: 'element', element: part.element, text: part.text } })
    const listed = (await commentsListOp(ctx, { runId: 'run-1', state: 'open' })).comments.find(c => c.id === comment.id)!
    expect(listed.removed).toBe(true)
    expect(listed.thread.at(-1)).toMatchObject({ agent: true, removed: true, movedFrom: { kind: 'element', element: part.element } })
  })
})
