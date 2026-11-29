/**
 * The way-in card, against the real test database (the unit's collaboration spec, section 3; safeguards, section 7):
 * Sam and Mia in a conversation homed in Sam's space with Kernel. Sam works in Storefront, Mia does not; Kernel is not
 * in Storefront, Ledger is; Ada is Storefront's admin and is not in the conversation.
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
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { offerWayIn } from '../card'
import { answerAgentJoinRequest, answerWayIn, getWayInFacts, REQUEST_NOT_FOUND, WAY_IN_NOT_FOUND } from '../operations'
import { appendMessage } from '../../store/messages'
import { getConversationMessages } from '../../conversationQueries'
import { AGENT_JOIN_REQUEST_TYPE } from '../../../notifications/notificationKinds'

const as = (user: { id: string }) => ({ user }) as never

async function world() {
  const [sam, mia, ada] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const storefront = await createProject({ name: 'Storefront' })
  await prisma.projectMember.createMany({ data: [
    { projectId: storefront.id, userId: sam.id, role: 'MEMBER' },
    { projectId: storefront.id, userId: ada.id, role: 'ADMIN' },
  ] })
  const [kernel, ledger] = await Promise.all([createAgent({ name: 'Kernel' }), createAgent({ name: 'Ledger' })])
  await prisma.projectAgent.create({ data: { projectId: storefront.id, agentId: ledger.id, direct: true } })
  const conversation = await createConversation({ openedById: sam.id, home: 'PERSON', agentId: kernel.id })
  await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: mia.id, role: 'MEMBER', addedById: sam.id } })
  await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', authorId: sam.id, turnId: 'turn-1', body: { text: 'check the orders for me' } })
  const capability = { conversationId: conversation.id, turnId: 'turn-1', actingUserId: sam.id, home: 'PERSON' as const }
  return { sam, mia, ada, storefront, kernel, ledger, conversation, capability }
}

describe('the way-in card', () => {
  it('is written from the refusal, labelled Storefront, and shows to nobody who cannot access Storefront', async () => {
    const w = await world()
    const cardId = await offerWayIn(w.capability, w.kernel.id, 'Storefront')
    expect(cardId).not.toBeNull()
    const row = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: cardId! } })
    expect(row.sourcePlaces).toEqual([`project:${w.storefront.id}`])
    // Once per turn.
    expect(await offerWayIn(w.capability, w.kernel.id, 'Storefront')).toBeNull()

    const samsPage = JSON.stringify(await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.sam)))
    expect(samsPage).toContain("Kernel can't access Storefront")
    expect(samsPage).toContain('Ledger')
    const miasPage = JSON.stringify(await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.mia)))
    expect(miasPage).not.toMatch(/Storefront|Ledger/)
    await expect(getWayInFacts({ conversationId: w.conversation.id, messageId: cardId! }, as(w.mia))).rejects.toMatchObject({ statusCode: 404, message: WAY_IN_NOT_FOUND })
  })

  it('is not written for an asker who cannot start work in the project, nor for an agent already in it', async () => {
    const w = await world()
    expect(await offerWayIn({ ...w.capability, actingUserId: w.mia.id }, w.kernel.id, 'Storefront')).toBeNull()
    expect(await offerWayIn(w.capability, w.ledger.id, 'Storefront')).toBeNull()
    expect(await prisma.conversationMessage.count({ where: { conversationId: w.conversation.id, kind: 'NOTICE' } })).toBe(0)
  })

  it('Sam may only ask; his request reaches Ada with no conversation content, and her Add puts Kernel in Storefront', async () => {
    const w = await world()
    const cardId = (await offerWayIn(w.capability, w.kernel.id, 'Storefront'))!
    expect(await getWayInFacts({ conversationId: w.conversation.id, messageId: cardId }, as(w.sam))).toMatchObject({ mayAdd: false, mayAsk: true, mayBringIn: true })
    await expect(answerWayIn({ conversationId: w.conversation.id, messageId: cardId, answer: 'add' }, as(w.sam))).rejects.toMatchObject({ statusCode: 403 })

    expect(await answerWayIn({ conversationId: w.conversation.id, messageId: cardId, answer: 'ask' }, as(w.sam))).toEqual({ state: 'asked' })
    const request = await prisma.notification.findFirstOrThrow({ where: { userId: w.ada.id, type: AGENT_JOIN_REQUEST_TYPE } })
    expect(request).toMatchObject({ conversationId: null, actionUrl: null, operationId: null, actorId: w.sam.id })
    expect(JSON.stringify(request)).not.toMatch(/orders|turn-1/)
    expect(JSON.stringify(request)).not.toContain(w.conversation.id)

    // Someone else's notification is not theirs to answer.
    await expect(answerAgentJoinRequest({ notificationId: request.id, answer: 'add' }, as(w.sam))).rejects.toMatchObject({ statusCode: 404, message: REQUEST_NOT_FOUND })
    expect(await answerAgentJoinRequest({ notificationId: request.id, answer: 'add' }, as(w.ada))).toEqual({ state: 'added' })
    expect(await prisma.projectAgent.findUnique({ where: { projectId_agentId: { projectId: w.storefront.id, agentId: w.kernel.id } } })).not.toBeNull()
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: request.id } })).status).toBe('handled')
  })

  it('an admin\'s Not now tells the asker in the conversation, and adds nothing', async () => {
    const w = await world()
    const cardId = (await offerWayIn(w.capability, w.kernel.id, 'Storefront'))!
    await answerWayIn({ conversationId: w.conversation.id, messageId: cardId, answer: 'ask' }, as(w.sam))
    const request = await prisma.notification.findFirstOrThrow({ where: { userId: w.ada.id, type: AGENT_JOIN_REQUEST_TYPE } })
    expect(await answerAgentJoinRequest({ notificationId: request.id, answer: 'not_now' }, as(w.ada))).toEqual({ state: 'declined' })
    expect(await prisma.projectAgent.count({ where: { projectId: w.storefront.id, agentId: w.kernel.id } })).toBe(0)
    expect(JSON.stringify(await getConversationMessages({ conversationId: w.conversation.id, limit: 50 } as never, as(w.sam)))).toContain('chose Not now')
  })

  it('Bring Ledger in adds Ledger to the conversation, and only an agent the card named', async () => {
    const w = await world()
    const cardId = (await offerWayIn(w.capability, w.kernel.id, 'Storefront'))!
    const other = await createAgent({ name: 'Other' })
    await expect(answerWayIn({ conversationId: w.conversation.id, messageId: cardId, answer: 'bring_in', bringInAgentId: other.id }, as(w.sam)))
      .rejects.toMatchObject({ statusCode: 409 })
    await answerWayIn({ conversationId: w.conversation.id, messageId: cardId, answer: 'bring_in', bringInAgentId: w.ledger.id }, as(w.sam))
    expect(await prisma.conversationMember.count({ where: { conversationId: w.conversation.id, agentId: w.ledger.id } })).toBe(1)
  })
})
