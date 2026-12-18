/**
 * Share, against the real test database (the unit's collaboration spec, section 5; security rules 2 and 6): Sam and
 * Mia are in a Storefront conversation with Kernel; only Sam can access Payments, so Kernel's Payments answer is in the
 * Payments channel.
 *
 * - The preview names Mia, who cannot access Payments, and the share is refused once that changed.
 * - Only someone who reads the source and may speak in the conversation shares it; Mia cannot share what she cannot
 *   read, and is told nothing of it.
 * - The share is Sam's message of the main conversation, with no source place, carrying the words and where they came
 *   from, and nothing else of the source.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: () => {}, stopRunningTurn: async () => {} }))
// A seam between Share's first look at who cannot access the source and its lock: the preview names people after it.
const between = vi.hoisted(() => ({ once: null as null | (() => Promise<void>) }))
vi.mock('../../../server/identity/people', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../server/identity/people')>()
  return {
    ...actual,
    peopleByIds: async (ids: readonly string[]) => {
      const run = between.once
      between.once = null
      if (run) await run()
      return actual.peopleByIds(ids)
    },
  }
})
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { getSharePreview, shareConversationMessage, PREVIEW_CHANGED } from '../operations'
import { SHARE_NOT_FOUND } from '../shareSource'
import { appendMessage } from '../../store/messages'
import { getConversationMessages } from '../../conversationQueries'
import { openJson } from '../../sealing'

const as = (user: { id: string }) => ({ user }) as never

async function world() {
  const [sam, mia, leo] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const [storefront, payments] = await Promise.all([createProject({ name: 'Storefront' }), createProject({ name: 'Payments' })])
  await prisma.projectMember.createMany({ data: [
    { projectId: storefront.id, userId: sam.id, role: 'MEMBER' },
    { projectId: storefront.id, userId: mia.id, role: 'MEMBER' },
    { projectId: storefront.id, userId: leo.id, role: 'MEMBER' },
    { projectId: payments.id, userId: sam.id, role: 'MEMBER' },
  ] })
  const kernel = await createAgent({ name: 'Kernel' })
  const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id, agentId: kernel.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
  // Kernel's answer from Payments: the router puts it in the Payments channel.
  const answer = await appendMessage({
    conversationId: conversation.id, role: 'AGENT', kind: 'TEXT', agentId: kernel.id, onlyFrom: true,
    alsoFrom: [`project:${payments.id}`], body: { text: 'Refund 4411 was paid twice.', skill: { id: 'a', name: 'secret-skill' } as never },
  })
  return { sam, mia, leo, storefront, payments, kernel, conversation, answerId: answer.message.id }
}

describe('Share @SC-2283', () => {
  it('previews who cannot access where it came from, then posts Sam\'s own message with the words and the label only', async () => {
    const w = await world()
    const preview = await getSharePreview({ conversationId: w.conversation.id, messageId: w.answerId }, as(w.sam))
    expect(preview).toMatchObject({ text: 'Refund 4411 was paid twice.', from: { kind: 'project', name: 'Payments' }, filesLeftOut: 0 })
    expect(preview.cannotAccess.map(p => p.personId)).toEqual([w.mia.id])

    const shared = await shareConversationMessage({
      conversationId: w.conversation.id, messageId: w.answerId, previewKey: preview.previewKey, clientMessageId: 'share-1',
    }, as(w.sam))
    const row = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: shared.messageId } })
    // Not a request: no turn answers it, and every later turn reads it.
    expect(row).toMatchObject({ role: 'PERSON', authorId: w.sam.id, channelId: null, sourcePlaces: [], queueState: 'TAKEN', turnId: null })
    expect(openJson(row.body)).toEqual({ text: 'Refund 4411 was paid twice.', sharedFrom: { kind: 'project', name: 'Payments' } })

    const miasPage = JSON.stringify(await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.mia)))
    expect(miasPage).toContain('Refund 4411 was paid twice.')
    expect(miasPage).not.toContain(w.answerId)
    expect(miasPage).not.toContain('secret-skill')
  })

  it('shares Sam\'s edit when he edits first, and posts once for one client id', async () => {
    const w = await world()
    const { previewKey } = await getSharePreview({ conversationId: w.conversation.id, messageId: w.answerId }, as(w.sam))
    const args = { conversationId: w.conversation.id, messageId: w.answerId, previewKey, clientMessageId: 'share-2', text: 'A refund was paid twice.' }
    const first = await shareConversationMessage(args, as(w.sam))
    const again = await shareConversationMessage(args, as(w.sam))
    expect(again).toMatchObject({ messageId: first.messageId, duplicate: true })
    const row = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: first.messageId } })
    expect(openJson<{ text: string }>(row.body).text).toBe('A refund was paid twice.')
  })

  it('is refused once someone who cannot access Payments joined after the preview', async () => {
    const w = await world()
    const { previewKey } = await getSharePreview({ conversationId: w.conversation.id, messageId: w.answerId }, as(w.sam))
    await prisma.conversationMember.create({ data: { conversationId: w.conversation.id, personId: w.leo.id, role: 'MEMBER', addedById: w.sam.id } })
    await expect(shareConversationMessage({ conversationId: w.conversation.id, messageId: w.answerId, previewKey, clientMessageId: 'share-3' }, as(w.sam)))
      .rejects.toMatchObject({ statusCode: 409, message: PREVIEW_CHANGED })
    expect(await prisma.conversationMessage.count({ where: { conversationId: w.conversation.id, role: 'PERSON' } })).toBe(0)
  })

  it('is refused when someone who cannot access Payments joins between its first look and its lock', async () => {
    const w = await world()
    const { previewKey } = await getSharePreview({ conversationId: w.conversation.id, messageId: w.answerId }, as(w.sam))
    between.once = async () => {
      await prisma.conversationMember.create({ data: { conversationId: w.conversation.id, personId: w.leo.id, role: 'MEMBER', addedById: w.sam.id } })
    }
    await expect(shareConversationMessage({ conversationId: w.conversation.id, messageId: w.answerId, previewKey, clientMessageId: 'share-5' }, as(w.sam)))
      .rejects.toMatchObject({ statusCode: 409, message: PREVIEW_CHANGED })
    expect(between.once).toBeNull()
    expect(await prisma.conversationMessage.count({ where: { conversationId: w.conversation.id, role: 'PERSON' } })).toBe(0)
  })

  it('is refused, as not found, to Mia, who cannot read the source, and to someone not in the conversation', async () => {
    const w = await world()
    await expect(getSharePreview({ conversationId: w.conversation.id, messageId: w.answerId }, as(w.mia)))
      .rejects.toMatchObject({ statusCode: 404, message: SHARE_NOT_FOUND })
    await expect(shareConversationMessage({ conversationId: w.conversation.id, messageId: w.answerId, previewKey: 'x', clientMessageId: 'share-4' }, as(w.mia)))
      .rejects.toMatchObject({ statusCode: 404, message: SHARE_NOT_FOUND })
    await expect(getSharePreview({ conversationId: w.conversation.id, messageId: w.answerId }, as(w.leo))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('shares only from a channel: a message of the main conversation is not a Share', async () => {
    const w = await world()
    const main = await appendMessage({ conversationId: w.conversation.id, role: 'AGENT', kind: 'TEXT', agentId: w.kernel.id, onlyFrom: true, alsoFrom: [], body: { text: 'hi' } })
    await expect(getSharePreview({ conversationId: w.conversation.id, messageId: main.message.id }, as(w.sam))).rejects.toMatchObject({ statusCode: 404 })
  })
})
