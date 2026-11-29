/**
 * Counts show only what their viewer may see (safeguards, section 5; security rule 21), against the real test
 * database: Sam and Mia in a Storefront conversation; only Sam can access Payments, and he added a photo there.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createConversation, createProject, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { getConversationHeader } from '../members/header'
import { appendMessage } from '../store/messages'

const as = (user: { id: string }) => ({ user }) as never

describe('the header\'s counts @SC-2288', () => {
  it('count Sam\'s Payments photo for Sam and not for Mia', async () => {
    const [sam, mia] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
    const [storefront, payments] = await Promise.all([createProject({ name: 'Storefront' }), createProject({ name: 'Payments' })])
    await prisma.projectMember.createMany({ data: [
      { projectId: storefront.id, userId: sam.id, role: 'MEMBER' }, { projectId: storefront.id, userId: mia.id, role: 'MEMBER' },
      { projectId: payments.id, userId: sam.id, role: 'MEMBER' },
    ] })
    const kernel = await createAgent({ name: 'Kernel' })
    const conversation = await createConversation({ openedById: sam.id, home: 'PROJECT', projectId: storefront.id, agentId: kernel.id })
    await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
    const place = `project:${payments.id}`
    const channel = await prisma.conversationChannel.create({ data: { conversationId: conversation.id, place } })
    const { message } = await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', authorId: sam.id, channelId: channel.id, body: { text: 'this receipt' } })
    await prisma.conversationAttachment.create({ data: {
      id: 'att-payments', conversationId: conversation.id, sourcePlace: place, name: 'receipt.png', kind: 'photo', type: 'image/png', size: 10,
      fingerprint: 'f', addedById: sam.id, messageId: message.id,
    } })

    expect((await getConversationHeader({ conversationId: conversation.id }, as(sam))).counts.photosAndFiles).toBe(1)
    expect((await getConversationHeader({ conversationId: conversation.id }, as(mia))).counts.photosAndFiles).toBe(0)
  })
})
