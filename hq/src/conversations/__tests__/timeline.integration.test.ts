/**
 * One timeline and sending to a part, against the real test database (the unit's collaboration spec, section 5;
 * safeguards, section 5, rule 21). Sam and Mia are in a Storefront conversation; only Sam can access Payments. What
 * Mia is given (her page, its numbers, her unread count, her inbox row's number and time) is the same whether or not
 * anything happens in Payments.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')
vi.mock('../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))

import { appendMessage } from '../store/messages'
import { createOperation } from '../store/operations'
import { getConversationMessages } from '../conversationQueries'
import { getConversationInbox } from '../inbox/getConversationInbox'
import { markConversationRead } from '../taskThread/operations'
import { sendConversationMessage } from '../sendMessage'
import { addConversationMember } from '../members/operations'
import { getConversationParts, PART_NOT_FOUND } from '../parts'
import { sealText } from '../sealing'

const as = (user: { id: string }) => ({ user }) as never
let n = 0
const id = () => `c-${++n}-${Date.now()}`

async function world() {
  const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject(), createProject()])
  await Promise.all([joinProjectAs(storefront.id, sam.id), joinProjectAs(storefront.id, mia.id), joinProjectAs(payments.id, sam.id)])
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id })
  return { sam, mia, storefront, payments, conversation }
}

/** Work in Payments: its card goes to the Payments channel, which hq opens for it. */
async function paymentsWork(conversationId: string, paymentsId: string, samId: string, title: string) {
  const operation = await createOperation(prisma, {
    data: {
      conversationId, kind: 'WORKER', mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k-${title}`, state: 'COMPLETED',
      title: sealText(title), authorisedById: samId, boundaryType: 'project', boundaryId: paymentsId,
    },
  })
  await appendMessage({ conversationId, role: 'PLATFORM', kind: 'RESULT', body: { title, summary: 'Seven refunds', outcome: 'done' } as never, operationId: operation.id })
}

async function whatMiaIsGiven(conversationId: string, mia: { id: string }) {
  const page = await getConversationMessages({ conversationId, limit: 2 }, as(mia))
  const older = page.hasMore ? await getConversationMessages({ conversationId, before: page.messages.at(-1)!.id, limit: 2 }, as(mia)) : null
  const row = (await getConversationInbox(undefined, as(mia))).conversations.find(c => c.id === conversationId)!
  return { page, older, unread: row.unread, lastSeq: row.lastSeq, lastMessageAt: row.lastMessageAt }
}

describe('one timeline per person', () => {
  describe('one timeline for a person @SC-shared-timeline', () => {
    it('gives Mia the same page, numbers, unread count and inbox row whatever happens in Payments', async () => {
      const { sam, mia, payments, conversation } = await world()
      // Before Mia joins, Payments work lands in the main conversation (Sam alone reads it): hidden from her after.
      await paymentsWork(conversation.id, payments.id, sam.id, 'Before Mia')
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      for (const text of ['one', 'two', 'three']) await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text } })
      const before = await whatMiaIsGiven(conversation.id, mia)

      await paymentsWork(conversation.id, payments.id, sam.id, 'Refunds')
      const channel = await prisma.conversationChannel.findFirstOrThrow({ where: { conversationId: conversation.id, place: `project:${payments.id}` } })
      await sendConversationMessage({ conversationId: conversation.id, clientMessageId: id(), text: 'and in May?', to: { kind: 'place', channelId: channel.id } }, as(sam))

      // Nothing here writes the one line hq leaves in place of an answer (a reply to a request Mia sees, moved to
      // Payments: an accepted trace), so nothing she is given may change.
      expect(await whatMiaIsGiven(conversation.id, mia)).toEqual(before)
      // Her numbers are times, never a part's count.
      for (const m of before.page.messages) expect(m.seq).toBe(Date.parse(m.createdAt))
    })

    it('shows Sam both parts in one timeline, each channel message naming its channel', async () => {
      const { sam, mia, payments, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'main' } })
      await paymentsWork(conversation.id, payments.id, sam.id, 'Refunds')
      const page = await getConversationMessages({ conversationId: conversation.id }, as(sam))
      const channel = await prisma.conversationChannel.findFirstOrThrow({ where: { conversationId: conversation.id, place: `project:${payments.id}` } })
      // The NOTICE is hq's line that Sam added Mia; her newcomer's line is in her own Private channel, not his.
      expect(page.messages.map(m => [m.kind, m.channelId ?? null])).toEqual([['RESULT', channel.id], ['TEXT', null], ['NOTICE', null]])
      const parts = await getConversationParts({ conversationId: conversation.id }, as(sam))
      expect(parts.parts.map(p => p.kind)).toEqual(['main', 'place', 'private'])
      expect((await getConversationParts({ conversationId: conversation.id }, as(mia))).choose).toBe(false)
    })

    it('offers Mia, added after work she cannot read, no To: though her newcomer\'s line opened her own channel (design review 1, finding 5)', async () => {
      const { sam, mia, payments, conversation } = await world()
      await paymentsWork(conversation.id, payments.id, sam.id, 'Refunds')
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      // hq opened her own channel for the line that she won't see Payments' earlier work.
      const own = await prisma.conversationChannel.findFirst({ where: { conversationId: conversation.id, place: `person:${mia.id}` } })
      expect(own).not.toBeNull()
      expect(await getConversationParts({ conversationId: conversation.id }, as(mia))).toEqual({ parts: [{ kind: 'main' }, { kind: 'private', channelId: own!.id }], choose: false })
    })

    it('refuses Mia a send to Payments exactly as a send to a channel that is not there, and stores nothing', async () => {
      const { sam, mia, payments, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await paymentsWork(conversation.id, payments.id, sam.id, 'Refunds')
      const channel = await prisma.conversationChannel.findFirstOrThrow({ where: { conversationId: conversation.id, place: `project:${payments.id}` } })
      const refused = (channelId: string) => sendConversationMessage({ conversationId: conversation.id, clientMessageId: id(), text: 'x', to: { kind: 'place', channelId } }, as(mia))
        .then(() => 'sent', (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
      expect(await refused(channel.id)).toEqual([404, PART_NOT_FOUND])
      expect(await refused('no-such-channel')).toEqual([404, PART_NOT_FOUND])
      expect(await prisma.conversationMessage.count({ where: { conversationId: conversation.id, role: 'PERSON' } })).toBe(0)
    })

    it('stores a message naming the sender\'s own Private channel by its id in it, and refuses anyone else\'s @SC-1005', async () => {
      const { sam, mia, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      const send = (user: { id: string }, to: unknown) => sendConversationMessage({ conversationId: conversation.id, clientMessageId: id(), text: 'the figures', to } as never, as(user))
      await send(sam, { kind: 'private' })
      const first = await prisma.conversationMessage.findFirstOrThrow({ where: { conversationId: conversation.id, role: 'PERSON' } })
      expect(first.channelId).not.toBeNull()
      const again = { kind: 'place', channelId: first.channelId! }
      await send(sam, again)
      await expect(send(mia, again)).rejects.toMatchObject({ statusCode: 404, message: PART_NOT_FOUND })
      const stored = await prisma.conversationMessage.findMany({ where: { conversationId: conversation.id, role: 'PERSON' }, select: { channelId: true } })
      expect(stored).toEqual([{ channelId: first.channelId }, { channelId: first.channelId }])
      const page = await getConversationMessages({ conversationId: conversation.id }, as(mia))
      expect(page.messages.filter(m => m.role === 'PERSON')).toEqual([])
    })

    it('counts unread across the parts a person reads, and a mark through a time clears it', async () => {
      const { sam, mia, payments, conversation } = await world()
      await addConversationMember({ conversationId: conversation.id, personId: mia.id }, as(sam))
      await appendMessage({ conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', body: { text: 'main' } })
      await paymentsWork(conversation.id, payments.id, sam.id, 'Refunds')
      const row = async (user: { id: string }) => (await getConversationInbox(undefined, as(user))).conversations.find(c => c.id === conversation.id)!
      expect((await row(sam)).unread).toBe(2)
      expect((await row(mia)).unread).toBe(1)
      await markConversationRead({ conversationId: conversation.id, throughSeq: (await row(sam)).lastSeq }, as(sam))
      expect((await row(sam)).unread).toBe(0)
      expect((await row(mia)).unread).toBe(1)
    })
  })
})
