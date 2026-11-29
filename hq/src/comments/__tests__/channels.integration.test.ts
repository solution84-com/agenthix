/**
 * Comments in channels against the real test database (comments spec sections 6 and 8; security rules 3, 4, 5 and 9;
 * plan 7.26, 6.10 and the channel half of 6.5): a comment on a file of a place not everyone reads goes with a message
 * into that place's channel, opened with it; a reply from the thread is fitted again when sent and goes into the
 * place's channel once the part it was sent in has a reader who cannot see the file; a new conversation's first
 * message carries comments only when everyone it starts with can see them. The message, its send and its reply always
 * agree on the part.
 *
 * Storefront: Sam and Mia. Payments: Sam alone. Leo: neither.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../conversations/coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import type { Prisma } from '@prisma/client'
import { commentFileKey, type CommentTarget } from '@agenthix/core'
import { admitMessage } from '../../conversations/coordinator/admission'
import { addConversationMember } from '../../conversations/members/operations'
import { getConversationMessages } from '../../conversations/conversationQueries'
import { startConversation } from '../../conversations/startConversation'
import { projectPlace } from '../../conversations/sourcePlaces'
import { getComment } from '../reading'
import { getCommentSendWhere } from '../sendWhere'
import { newCommentId, sealPart, sealWords } from '../records'

const as = (user: { id: string }) => ({ user }) as never
const texts = (page: { messages: { body: unknown }[] }) => page.messages.map(m => JSON.stringify(m.body)).join()

async function world() {
  const [sam, mia, leo] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject({ name: 'Storefront' }), createProject({ name: 'Payments' })])
  await Promise.all([joinProjectAs(storefront.id, sam.id), joinProjectAs(storefront.id, mia.id), joinProjectAs(payments.id, sam.id)])
  // Storefront's agent, so a conversation can be started there.
  const kernel = await createAgent({ name: 'Kernel' })
  await prisma.projectAgent.create({ data: { projectId: storefront.id, agentId: kernel.id } })
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
  await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
  return { sam, mia, leo, storefront, payments, conversation }
}

/** A comment on a place's file, as `addComment` writes it, without asking a site for the file. */
async function commentOn(projectId: string, byId: string, says: string) {
  const file: CommentTarget = { loc: { ownerType: 'project', ownerId: projectId, workspaceId: null, taskId: null }, path: 'plans/pricing.md' }
  const id = newCommentId()
  await prisma.comment.create({
    data: {
      id, fileKey: commentFileKey(file), file: file as unknown as Prisma.InputJsonValue, sourcePlace: projectPlace(projectId), byId,
      part: sealPart({ kind: 'block', lines: [3, 3], text: 'Next day delivery' }), says: sealWords(says),
    },
  })
  return id
}

const channelOf = (conversationId: string, place: string) =>
  prisma.conversationChannel.findUnique({ where: { conversationId_place: { conversationId, place } } })

describe('Send to chat, into a place\'s channel (rule 4; plan 6.5, 7.26) @SC-2257', () => {
  it('says beforehand where it goes, then goes into the Payments channel, opened with the message, the send recorded there', async () => {
    const { sam, mia, payments, conversation } = await world()
    const id = await commentOn(payments.id, sam.id, 'Should refunds show here?')
    expect(await getCommentSendWhere({ conversationId: conversation.id, comments: [id] }, as(sam)))
      .toEqual({ kind: 'place', place: projectPlace(payments.id), name: 'Payments', open: false })
    expect(await channelOf(conversation.id, projectPlace(payments.id))).toBeNull()

    const sent = await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'Have a look at this', comments: [id] }, sam.id)
    const channel = await channelOf(conversation.id, projectPlace(payments.id))
    expect(channel).not.toBeNull()
    const message = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: sent.messageId } })
    expect(message.channelId).toBe(channel!.id)
    expect(await prisma.commentSend.findMany({ where: { commentId: id }, select: { channelId: true, messageId: true } }))
      .toEqual([{ channelId: channel!.id, messageId: sent.messageId }])
    // Mia reads the main conversation only: nothing of the message reaches her.
    expect(texts(await getConversationMessages({ conversationId: conversation.id }, as(mia)))).not.toContain('Have a look at this')
    expect(await getCommentSendWhere({ conversationId: conversation.id, comments: [id] }, as(sam)))
      .toMatchObject({ kind: 'place', open: true })
  })

  it('a comment everyone sees, sent with it into the channel, names the conversation only to the channel\'s readers (rule 3)', async () => {
    const { sam, mia, storefront, payments, conversation } = await world()
    const pay = await commentOn(payments.id, sam.id, 'Refunds?')
    const shop = await commentOn(storefront.id, sam.id, 'Price?')
    await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'Both', comments: [shop, pay] }, sam.id)
    const hers = await getComment({ commentId: shop }, as(mia))
    expect(hers.sends).toHaveLength(1)
    expect(hers.sends[0]).toMatchObject({ conversation: null, messageId: null })
    const his = await getComment({ commentId: shop }, as(sam))
    expect(his.sends[0].conversation?.id).toBe(conversation.id)
  })

  it('is refused whole when sent to another place\'s channel, and never moved from it', async () => {
    const { sam, storefront, payments, conversation } = await world()
    const open = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place: projectPlace(storefront.id) } })
    const id = await commentOn(payments.id, sam.id, 'Refunds?')
    await expect(admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'x', comments: [id], to: { kind: 'place', channelId: open.id } }, sam.id))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("can't go here") })
    expect(await prisma.commentSend.count()).toBe(0)
    expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id, authorId: sam.id, clientMessageId: 'm1' } })).toBe(0)
  })
})

describe('a reply from the thread, fitted again when sent (rule 5; plan 6.10)', () => {
  it('goes to the main conversation it was sent in, then into the Storefront channel once Leo, who cannot see the file, joins', async () => {
    const { sam, mia, leo, storefront, conversation } = await world()
    const id = await commentOn(storefront.id, sam.id, 'Next day as the default?')
    await admitMessage({ conversationId: conversation.id, clientMessageId: 'm1', text: 'Please', comments: [id] }, sam.id)
    expect((await prisma.commentSend.findFirstOrThrow({ where: { commentId: id } })).channelId).toBeNull()

    const first = await admitMessage({ conversationId: conversation.id, clientMessageId: 'r1', text: 'And the price too', replyTo: id }, mia.id)
    expect((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: first.messageId } })).channelId).toBeNull()

    await addConversationMember({ conversationId: conversation.id, personId: leo.id }, as(sam))
    expect(await getCommentSendWhere({ conversationId: conversation.id, replyTo: id }, as(sam)))
      .toEqual({ kind: 'place', place: projectPlace(storefront.id), name: 'Storefront', open: false })
    const second = await admitMessage({ conversationId: conversation.id, clientMessageId: 'r2', text: 'One more round', replyTo: id }, sam.id)
    const channel = await channelOf(conversation.id, projectPlace(storefront.id))
    expect(channel).not.toBeNull()
    expect((await prisma.conversationMessage.findUniqueOrThrow({ where: { id: second.messageId } })).channelId).toBe(channel!.id)
    const reply = await prisma.commentReply.findFirstOrThrow({ where: { commentId: id, byUserId: sam.id } })
    expect(reply.sentToChannelId).toBe(channel!.id)
    expect((await prisma.commentSend.findFirstOrThrow({ where: { replyId: reply.id } })).channelId).toBe(channel!.id)
    // Leo reads none of it.
    expect(texts(await getConversationMessages({ conversationId: conversation.id }, as(leo)))).not.toContain('One more round')
  })

  it('is refused, posting nothing, for a comment never sent to the conversation', async () => {
    const { sam, storefront, conversation } = await world()
    const id = await commentOn(storefront.id, sam.id, 'Hm')
    await expect(admitMessage({ conversationId: conversation.id, clientMessageId: 'r1', text: 'x', replyTo: id }, sam.id))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('was not sent where you can post') })
    expect(await prisma.commentReply.count()).toBe(0)
  })
})

describe('a new conversation\'s first message (plan 6.5)', () => {
  it('carries a comment everyone it starts with can see, recorded in its main conversation', async () => {
    const { sam, mia, storefront } = await world()
    const id = await commentOn(storefront.id, sam.id, 'Price?')
    const started = await startConversation({ home: 'PROJECT', projectId: storefront.id, clientMessageId: 'n1', text: 'About this', people: [mia.id], comments: [id] }, as(sam))
    const send = await prisma.commentSend.findFirstOrThrow({ where: { commentId: id } })
    expect(send).toMatchObject({ conversationId: started.conversationId, channelId: null, messageId: started.messageId })
  })

  it('starts nothing when someone it starts with cannot see the file, checked when it is created', async () => {
    const { sam, leo, storefront } = await world()
    const id = await commentOn(storefront.id, sam.id, 'Price?')
    const before = await prisma.conversation.count()
    await expect(startConversation({ home: 'PROJECT', projectId: storefront.id, clientMessageId: 'n2', text: 'About this', people: [leo.id], comments: [id] }, as(sam)))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("can't go here") })
    expect(await prisma.conversation.count()).toBe(before)
    expect(await prisma.commentSend.count()).toBe(0)
  })

  it('starts nothing for a comment resolved since its chip was made', async () => {
    const { sam, storefront } = await world()
    const id = await commentOn(storefront.id, sam.id, 'Price?')
    await prisma.comment.update({ where: { id }, data: { state: 'resolved', resolvedAt: new Date(), resolvedById: sam.id } })
    const before = await prisma.conversation.count()
    await expect(startConversation({ home: 'PROJECT', projectId: storefront.id, clientMessageId: 'n3', text: 'x', comments: [id] }, as(sam)))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('resolved') })
    expect(await prisma.conversation.count()).toBe(before)
  })
})
