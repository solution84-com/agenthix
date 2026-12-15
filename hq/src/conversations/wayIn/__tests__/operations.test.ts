/**
 * The presses on a way-in card check the presser's own authority (collaboration, section 3; safeguards, section 7):
 * Sam asked, Ada is Storefront's admin, Mia cannot see the card. The records are in memory.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({
  card: null as null | { id: string; conversationId: string; channelId: string | null; sourcePlaces: string[]; body: string },
  notifications: [] as Array<Record<string, unknown>>,
  assigned: [] as string[], conversationAgents: [] as string[], lines: [] as string[],
  admins: ['ada'], seeing: new Set(['sam', 'ada']), members: new Set(['sam', 'mia']),
}))
const { HttpError } = vi.hoisted(() => ({ HttpError: class extends Error { constructor(public statusCode: number, message?: string) { super(message) } } }))
vi.mock('wasp/server', () => ({
  HttpError,
  prisma: {
    conversationMessage: {
      findFirst: async ({ where }: { where: { id: string } }) => (s.card && s.card.id === where.id ? s.card : null),
      update: async ({ data }: { data: { body: string } }) => { s.card!.body = data.body; return s.card },
    },
    notification: {
      createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => { s.notifications.push(...data.map((d, i) => ({ id: `n${s.notifications.length + i}`, status: 'unread', ...d }))) },
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => s.notifications.find(n => n.id === where.id && n.userId === where.userId) ?? null,
      findMany: async () => s.notifications.filter(n => n.status !== 'handled'),
      updateMany: async ({ where }: { where: { subjectKey: string } }) => { for (const n of s.notifications) if (n.subjectKey === where.subjectKey) n.status = 'handled' },
    },
    projectMember: { findMany: async () => s.admins.map(userId => ({ userId })) },
    projectAgent: { findUnique: async ({ where }: { where: { projectId_agentId: { agentId: string } } }) => (where.projectId_agentId.agentId === 'ledger' ? { agentId: 'ledger' } : null) },
  },
}))
vi.mock('../../sealing', () => ({ openJson: (v: string) => JSON.parse(v), sealJson: (v: unknown) => JSON.stringify(v) }))
vi.mock('../../readingRule', () => ({ requireConversationReader: async (id: string) => ({ id }) }))
vi.mock('../../members/reading', () => ({ isPersonIn: async (_c: string, u: string) => s.members.has(u), maySeeRecord: async (_c: string, _r: unknown, u: string) => s.seeing.has(u) }))
vi.mock('../../members/membership', () => ({ addAgent: async (_c: string, _a: string, agentId: string) => { s.conversationAgents.push(agentId) } }))
vi.mock('../../store/messages', () => ({ appendMessage: async (input: { body: { text: string } }) => { s.lines.push(input.body.text); return { message: {} } }, toMessageView: (r: unknown) => r }))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: () => {}, messageUpdated: () => {} } }))
vi.mock('../../../projects/membership', () => ({
  requireMayAssignAgents: async (_p: string, u: string) => { if (!s.admins.includes(u)) throw new HttpError(403, 'admins only') },
  projectAdmins: async () => s.admins,
}))
vi.mock('../../../projects/agentAssignment', () => ({ addAgentToProject: async ({ agentId }: { agentId: string }) => { s.assigned.push(agentId) } }))
vi.mock('../../../server/identity/people', () => ({ personById: async () => ({ name: 'Sam' }) }))
vi.mock('../../../server/personEvents', () => ({ notificationsChanged: () => {} }))
vi.mock('../card', () => ({ storedWayInOf: (body: { wayIn?: unknown }) => body.wayIn ?? null }))

import { answerAgentJoinRequest, answerWayIn, getWayInFacts, REQUEST_NOT_FOUND, WAY_IN_NOT_FOUND } from '../operations'

const as = (id: string) => ({ user: { id } })
const card = { conversationId: 'conv', messageId: 'card' }
const wayIn = () => JSON.parse(s.card!.body).wayIn

beforeEach(() => {
  s.notifications.length = 0; s.assigned.length = 0; s.conversationAgents.length = 0; s.lines.length = 0
  s.admins = ['ada']; s.seeing = new Set(['sam', 'ada']); s.members = new Set(['sam', 'mia'])
  s.card = { id: 'card', conversationId: 'conv', channelId: 'ch-shop', sourcePlaces: ['project:shop'], body: JSON.stringify({
    text: "Kernel can't access Storefront. Add Kernel to Storefront?",
    wayIn: { state: 'offered', agentId: 'kernel', agentName: 'Kernel', projectId: 'shop', projectName: 'Storefront', askerId: 'sam', bringIn: [{ agentId: 'ledger', name: 'Ledger' }] },
  }) }
})

describe('the presses on a way-in card', () => {
  it('a card the presser cannot see is not there, for every press', async () => {
    await expect(getWayInFacts(card, as('mia'))).rejects.toMatchObject({ statusCode: 404, message: WAY_IN_NOT_FOUND })
    for (const answer of ['add', 'ask', 'bring_in'] as const) {
      await expect(answerWayIn({ ...card, answer, bringInAgentId: 'ledger' }, as('mia'))).rejects.toMatchObject({ statusCode: 404 })
    }
    expect([s.assigned, s.conversationAgents, s.notifications]).toEqual([[], [], []])
  })

  it('Add by someone who may not add agents there is refused, and assigns nothing', async () => {
    expect(await getWayInFacts(card, as('sam'))).toMatchObject({ mayAdd: false, mayAsk: true })
    await expect(answerWayIn({ ...card, answer: 'add' }, as('sam'))).rejects.toMatchObject({ statusCode: 403 })
    expect(s.assigned).toEqual([])
    expect(wayIn().state).toBe('offered')
  })

  it('Ask is the asker\'s alone; the request carries no conversation, link or words of it', async () => {
    s.seeing.add('mia')
    await expect(answerWayIn({ ...card, answer: 'ask' }, as('mia'))).rejects.toMatchObject({ statusCode: 403 })
    expect(await answerWayIn({ ...card, answer: 'ask' }, as('sam'))).toEqual({ state: 'asked' })
    expect(s.notifications).toHaveLength(1)
    const n = s.notifications[0]!
    expect(n).toMatchObject({ userId: 'ada', subjectKey: 'agent-join:card', title: 'Add Kernel to Storefront?', body: 'Someone in a conversation asked for Kernel to work in Storefront.' })
    expect(JSON.stringify(n)).not.toContain('Sam')
    expect(n.conversationId).toBeUndefined()
    expect(n.actionUrl).toBeUndefined()
    expect(Object.values(n)).not.toContain('conv')
    // Who asked is an id, named when the notification is read; never a name in its stored words.
    expect(n.actorId).toBe('sam')
  })

  it('a request is answered only by its own admin, still an admin; Not now tells the asker and adds nothing', async () => {
    await answerWayIn({ ...card, answer: 'ask' }, as('sam'))
    const id = s.notifications[0]!.id as string
    await expect(answerAgentJoinRequest({ notificationId: id, answer: 'add' }, as('sam'))).rejects.toMatchObject({ statusCode: 404, message: REQUEST_NOT_FOUND })
    s.admins = []
    await expect(answerAgentJoinRequest({ notificationId: id, answer: 'add' }, as('ada'))).rejects.toMatchObject({ statusCode: 403 })
    await expect(answerAgentJoinRequest({ notificationId: id, answer: 'not_now' }, as('ada'))).rejects.toMatchObject({ statusCode: 403 })
    s.admins = ['ada']
    expect(await answerAgentJoinRequest({ notificationId: id, answer: 'not_now' }, as('ada'))).toEqual({ state: 'declined' })
    expect(s.assigned).toEqual([])
    expect(s.lines).toEqual(["A Storefront admin chose Not now, so Kernel isn't in Storefront."])
    expect(s.notifications[0]!.status).toBe('handled')
  })

  it('an admin\'s Add from the request puts Kernel in Storefront once', async () => {
    await answerWayIn({ ...card, answer: 'ask' }, as('sam'))
    const id = s.notifications[0]!.id as string
    expect(await answerAgentJoinRequest({ notificationId: id, answer: 'add' }, as('ada'))).toEqual({ state: 'added' })
    expect(await answerWayIn({ ...card, answer: 'add' }, as('ada'))).toEqual({ state: 'added' })
    expect(s.assigned).toEqual(['kernel'])
  })

  it('a request whose card is gone is handled and answers not found', async () => {
    await answerWayIn({ ...card, answer: 'ask' }, as('sam'))
    s.card = null
    await expect(answerAgentJoinRequest({ notificationId: 'n0', answer: 'add' }, as('ada'))).rejects.toMatchObject({ statusCode: 404 })
    expect(s.notifications[0]!.status).toBe('handled')
  })

  it('Bring in takes only an agent the card named, still in the project, by a member of the conversation', async () => {
    await expect(answerWayIn({ ...card, answer: 'bring_in', bringInAgentId: 'other' }, as('sam'))).rejects.toMatchObject({ statusCode: 409 })
    s.seeing.add('leo')
    await expect(answerWayIn({ ...card, answer: 'bring_in', bringInAgentId: 'ledger' }, as('leo'))).rejects.toMatchObject({ statusCode: 403 })
    await answerWayIn({ ...card, answer: 'bring_in', bringInAgentId: 'ledger' }, as('sam'))
    expect(s.conversationAgents).toEqual(['ledger'])
    expect(wayIn().broughtIn).toEqual(['ledger'])
  })
})
