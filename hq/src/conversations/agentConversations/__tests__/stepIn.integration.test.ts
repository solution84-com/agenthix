/**
 * Its person stepping into an agent conversation (the unit's agent conversations spec, *Its person steps in by
 * mentioning an agent*), against the real test database: what a message from the run's person there does, and which
 * agent answers it and for whom.
 *
 * Kernel's run on QR-14 (Storefront, for Mia) asked Architect, also in Storefront, so the agent conversation is
 * Storefront's, led by Kernel, with Mia its one member. Scout also works in Storefront; Ledger works in Payments.
 * Turns are claimed and their answering agent decided as the scheduler would; no model is called (the lead's light
 * model is a fake), and no site.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const actual = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { ...actual, prisma }
})
vi.mock('../../../storage/workspaceStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../storage/workspaceStore')>()
  return { ...actual, getWorkspace: vi.fn() }
})
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../server/controlplane/capabilityRun', () => ({ runOfCapability: async (_c: unknown, runId: string) => ({ id: runId }) }))
vi.mock('../../coordinator/scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../coordinator/scheduler')>()),
  scheduleConversation: vi.fn(),
}))
// The lead's light model is never reached here: one reader of the main conversation means its agent answers.
const lead = vi.hoisted(() => ({ asked: 0 }))
vi.mock('../../answering/lead', async importOriginal => ({
  ...(await importOriginal<object>()),
  askLead: async () => { lead.asked += 1; return null },
}))

import { ensureHqSigningKey } from '../../../server/identity/signingKeyService'
import { site } from '../../../server/identity/__tests__/capabilityFixtures'
import { createTestTask } from '../../../test/factories'
import { writePackage } from '../../../packages/packageStore'
import { writeAgentContent } from '../../../packages/agentPackageService'
import { createProvider, setOrgDefaults } from '../../../routing/__tests__/routingFixtures'
import { askAgentOp } from '../askAgent'
import { sendConversationMessage } from '../../sendMessage'
import { appendMessage } from '../../store/messages'
import { claimNextTurn } from '../../coordinator/claim'
import { releaseLock } from '../../coordinator/lock'
import { partFilter } from '../../members/parts'
import { answeringFor, type AnsweringDeps } from '../../answering/answering'
import { conversationViewFor } from '../../conversationQueries'
import { changeConversationHome, getHomeChoices, HOME_REFUSALS } from '../../members/homeChange'
import { getConversationHeader } from '../../members/header'

const deps: AnsweringDeps = {
  model: { complete: async () => { throw new Error('no model in this test') } },
  appendMessage,
  events: { message: () => {} },
  record: { finish: async (turnId, end) => (await prisma.inferenceTurn.updateMany({ where: { id: turnId }, data: { state: end.state, endedAt: end.at } })).count === 1 },
  part: (c, channelId) => partFilter(c, channelId),
  now: () => new Date(),
}

async function seed() {
  const s = await site('site-1', true)
  await prisma.executionSite.update({ where: { id: s.id }, data: { protocolVersion: '1.4' } })
  for (const id of ['mia', 'sam']) await prisma.user.create({ data: { id, displayName: id } })
  await prisma.project.create({ data: { id: 'shop', name: 'Storefront', key: 'QR', executionSiteId: s.id } })
  await prisma.project.create({ data: { id: 'pay', name: 'Payments', key: 'PAY', executionSiteId: s.id } })
  await prisma.projectMember.createMany({ data: [{ projectId: 'shop', userId: 'mia' }, { projectId: 'pay', userId: 'mia' }, { projectId: 'shop', userId: 'sam' }] })
  for (const [id, name] of [['kernel', 'Kernel'], ['architect', 'Architect'], ['scout', 'Scout'], ['ledger', 'Ledger']]) {
    await prisma.agent.create({ data: { id, name, handle: id, approval: 'bypassed' } })
  }
  await prisma.projectAgent.createMany({ data: [{ projectId: 'shop', agentId: 'kernel' }, { projectId: 'shop', agentId: 'scout' }, { projectId: 'shop', agentId: 'architect' }, { projectId: 'pay', agentId: 'ledger' }] })
  await writePackage({ kind: 'platform', key: 'platform', files: [], updatedById: null })
  for (const id of ['kernel', 'architect']) await writeAgentContent(id, { instructions: 'Answer from what you can read.', skillFiles: [] }, null)
  await createTestTask({ data: { id: 't1', title: 'Checkout', projectId: 'shop', number: 14, onBehalfOfUserId: 'mia', assignedAgentId: 'kernel' } })
  const provider = await createProvider({ vendor: 'anthropic' })
  await setOrgDefaults({ conversation: { providerId: provider.id, model: 'claude-haiku-4-5' } })
}

const runCtx = () => ({ kind: 'run' as const, claims: { taskId: 't1', projectId: 'shop', agentId: 'kernel', sessionId: 'task-session', siteId: 'site-1', onBehalfOfUserId: 'mia', userId: 'mia', startedBy: 'person' } as never })

let n = 0
const send = (userId: string, conversationId: string, text: string, to?: unknown) =>
  sendConversationMessage({ conversationId, clientMessageId: `step-${n++}`, text, ...(to ? { to } : {}) } as never, { user: { id: userId } })

/** Claims the next turn and decides who answers it, as the scheduler does; the lock is let go after. */
async function next(conversationId: string) {
  const { claimed } = await claimNextTurn(conversationId)
  if (!claimed) return null
  const answering = await answeringFor(claimed, deps)
  await releaseLock(prisma, conversationId, claimed.turnId)
  return { claimed, answering }
}

const answeredBy = (t: Awaited<ReturnType<typeof next>>) => (t?.answering.kind === 'answer' ? t.answering.claimed.conversation.agentId : null)

/** The agent conversation of QR-14, with Architect's answer in its main conversation. */
async function answeredConversation() {
  await askAgentOp(runCtx(), { agent: 'architect', question: 'How are payments reconciled?', runId: 'run-1' })
  const ask = await prisma.agentAsk.findFirstOrThrow()
  const { applyAnswerFrame } = await import('../answers')
  const { addRun } = await import('../../../test/fakes/siteRuntimeStore')
  addRun('site-1', { id: ask.answeringRunId!, outputText: 'They reconcile nightly.' } as never)
  await applyAnswerFrame({ runId: ask.answeringRunId!, status: 'COMPLETED' } as never, 'site-1', async () => {})
  const answered = await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })
  expect(answered.state).toBe('ANSWERED')
  return { conversationId: ask.conversationId, answerMessageId: answered.answerMessageId! }
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  lead.asked = 0
  await seed()
  await ensureHqSigningKey()
})

describe('an agent conversation opens as one @SC-2295', () => {
  it('is marked an agent conversation on its view, and an ordinary conversation is not', async () => {
    const { conversationId } = await answeredConversation()
    expect((await conversationViewFor(conversationId, 'mia')).agentConversation).toBe(true)
    const plain = await prisma.conversation.create({ data: { home: 'PROJECT', projectId: 'shop', openedById: 'mia', agentId: 'kernel', members: { create: { personId: 'mia', role: 'ADMIN', addedById: 'mia' } } } })
    expect((await conversationViewFor(plain.id, 'mia')).agentConversation).toBeUndefined()
  })
})

describe('an agent conversation keeps its home', () => {
  it('belongs to its asking task’s project: moving it is refused with words, and neither the header nor the choices offer it', async () => {
    const { conversationId } = await answeredConversation()
    await expect(changeConversationHome({ conversationId, to: { kind: 'space' } }, { user: { id: 'mia' } }))
      .rejects.toMatchObject({ statusCode: 409, message: HOME_REFUSALS.agentConversation })
    expect(await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } })).toMatchObject({ home: 'PROJECT', projectId: 'shop' })
    expect((await getHomeChoices({ conversationId }, { user: { id: 'mia' } })).mayChange).toBe(false)
    expect((await getConversationHeader({ conversationId }, { user: { id: 'mia' } } as never)).mayChangeHome).toBe(false)
  })
})

describe('each message names the run that wrote it (run ›)', () => {
  it('the question names the asking run, to its reader; a person’s message names none', async () => {
    const { conversationId } = await answeredConversation()
    await send('mia', conversationId, 'Thanks.')
    const { getConversationMessages } = await import('../../conversationQueries')
    const page = await getConversationMessages({ conversationId }, { user: { id: 'mia' } })
    const question = page.messages.find(m => m.role === 'AGENT' && m.kind === 'TEXT' && m.agentId === 'kernel')
    expect(question?.runId).toBe('run-1')
    expect(page.messages.find(m => m.role === 'PERSON')?.runId).toBeUndefined()
  })
})

describe('its person steps in', () => {
  it('a plain message is answered by the asking agent, Kernel, as an ordinary turn for Mia: not by the task run, not by Architect', async () => {
    const { conversationId } = await answeredConversation()
    await send('mia', conversationId, 'Thanks, carry on with Postgres.')
    const turn = await next(conversationId)
    expect(turn?.claimed).toMatchObject({ actingUserId: 'mia', trigger: 'MESSAGE' })
    expect(turn?.claimed.channelId ?? null).toBeNull()
    expect(answeredBy(turn)).toBe('kernel')
    expect(lead.asked).toBe(0)
  })

  it('a mention of an agent of the conversation’s own project adds it and it answers, for Mia', async () => {
    const { conversationId } = await answeredConversation()
    await send('mia', conversationId, '@scout can you check the retention limit?')
    expect(await prisma.conversationMember.findFirst({ where: { conversationId, agentId: 'scout' } })).not.toBeNull()
    const turn = await next(conversationId)
    expect(turn?.claimed.actingUserId).toBe('mia')
    expect(answeredBy(turn)).toBe('scout')
  })

  it('a mention of an agent in another project adds nobody: Kernel answers it, and Ledger is never reached', async () => {
    const { conversationId } = await answeredConversation()
    await send('mia', conversationId, '@ledger note the retention limit we agreed for job rows.')
    expect(await prisma.conversationMember.findFirst({ where: { conversationId, agentId: 'ledger' } })).toBeNull()
    const turn = await next(conversationId)
    expect(turn?.claimed.actingUserId).toBe('mia')
    expect(answeredBy(turn)).toBe('kernel')
  })

  it('anyone else in Storefront cannot speak in it, and nothing is stored', async () => {
    const { conversationId } = await answeredConversation()
    const before = await prisma.conversationMessage.count({ where: { conversationId } })
    await expect(send('sam', conversationId, 'hello')).rejects.toMatchObject({ statusCode: 404 })
    expect(await prisma.conversationMessage.count({ where: { conversationId } })).toBe(before)
  })

  it('the answer is in the main conversation, named by Architect, with the run that wrote it', async () => {
    const { conversationId, answerMessageId } = await answeredConversation()
    const { getConversationMessages } = await import('../../conversationQueries')
    const page = await getConversationMessages({ conversationId }, { user: { id: 'mia' } })
    const answer = page.messages.find(m => m.id === answerMessageId)
    expect(answer).toMatchObject({ role: 'AGENT', agentId: 'architect' })
    expect(answer?.runId).toBeDefined()
  })
})
