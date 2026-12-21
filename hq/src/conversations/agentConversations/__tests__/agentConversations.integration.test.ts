/**
 * Agent conversations against the real test database (the unit's agent conversations spec, security rules 1 to 3):
 *
 * - an answering worker's capability is the read-only one at the mint and again at the renewal, signed as its
 *   project with no person's runner, and the data path refuses it a write;
 * - an agent asks only agents in its run's own project: an ask into another project is refused, though the run's
 *   person can access both, before anything is made, spent or sent; one in its own project is answered, the answer
 *   named by the agent that gave it, and wakes the task's run;
 * - the cap is one conditional raise: asks at the cap, even at once, ask nobody, and the task says so;
 * - an ask no working model can answer is refused before anything is spent or written, and an answer that fails keeps
 *   a fixed reason, given on the card to its person alone.
 *
 * No site is called: the answering run's dispatch is the shared fake's, and its end is applied as a frame.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError }
})
vi.mock('../../../storage/workspaceStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../storage/workspaceStore')>()
  return { ...actual, getWorkspace: vi.fn() }
})
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../server/controlplane/capabilityRun', () => ({ runOfCapability: async (_c: unknown, runId: string) => ({ id: runId }) }))

import { resolveCapabilityClaims, renewCapability } from '../../../server/identity/capabilityService'
import { ensureHqSigningKey } from '../../../server/identity/signingKeyService'
import { callOperation } from '../../../server/controlplane/operations'
import { resolvePrimaryLocation } from '../../../storage/primaryLocationService'
import { askAgentOp, AGENT_EXCHANGE_CAP } from '../askAgent'
import { addPerson } from '../../members/membership'
import { site } from '../../../server/identity/__tests__/capabilityFixtures'
import { createProject, createTestTask } from '../../../test/factories'
import { writePackage } from '../../../packages/packageStore'
import { writeAgentContent } from '../../../packages/agentPackageService'
import { createProvider, setOrgDefaults } from '../../../routing/__tests__/routingFixtures'
import { getAgentAskCards } from '../askCards'
import { conversationViewFor } from '../../conversationQueries'

async function seed() {
  const s = await site('site-1', true)
  await prisma.executionSite.update({ where: { id: s.id }, data: { protocolVersion: '1.4' } })
  for (const id of ['mia', 'sam']) await prisma.user.create({ data: { id, displayName: id } })
  await createProject({ id: 'shop', name: 'Storefront', key: 'QR', executionSiteId: s.id })
  await createProject({ id: 'pay', name: 'Payments', key: 'PAY', executionSiteId: s.id })
  await prisma.projectMember.createMany({ data: [{ projectId: 'shop', userId: 'mia' }, { projectId: 'pay', userId: 'mia' }, { projectId: 'shop', userId: 'sam' }] })
  await prisma.agent.create({ data: { id: 'kernel', name: 'Kernel', handle: 'kernel', approval: 'bypassed' } })
  await prisma.agent.create({ data: { id: 'architect', name: 'Architect', handle: 'architect', approval: 'bypassed' } })
  await prisma.agent.create({ data: { id: 'ledger', name: 'Ledger', handle: 'ledger', approval: 'bypassed' } })
  await prisma.projectAgent.createMany({ data: [{ projectId: 'shop', agentId: 'kernel' }, { projectId: 'shop', agentId: 'architect' }, { projectId: 'pay', agentId: 'ledger' }] })
  // The asked agent has its instructions saved, and hq its platform package, as every run needs.
  await writePackage({ kind: 'platform', key: 'platform', files: [], updatedById: null })
  for (const id of ['kernel', 'architect', 'ledger']) await writeAgentContent(id, { instructions: 'Answer from what you can read.', skillFiles: [] }, null)
  await createTestTask({ data: { id: 't1', title: 'Checkout', projectId: 'shop', number: 14, onBehalfOfUserId: 'mia', assignedAgentId: 'kernel' } })
  // The organisation's working model, which the answering run resolves with no person (an obviously fake key).
  const provider = await createProvider({ vendor: 'anthropic' })
  await setOrgDefaults({ conversation: { providerId: provider.id, model: 'claude-haiku-4-5' } })
}

const runCtx = () => ({ kind: 'run' as const, claims: { taskId: 't1', projectId: 'shop', agentId: 'kernel', sessionId: 'task-session', siteId: 'site-1', onBehalfOfUserId: 'mia', userId: 'mia', startedBy: 'person' } as never })

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await seed()
  await ensureHqSigningKey()
})

describe('an answering worker’s capability @SC-2293', () => {
  it('is read-only and runs as its project at the mint and at the renewal, and the data path refuses it a write', async () => {
    await askAgentOp(runCtx(), { agent: 'architect', question: 'How are payments reconciled?', runId: 'run-1' })
    const worker = await prisma.agentSession.findFirstOrThrow({ where: { sessionType: 'answer' } })
    const agent = await prisma.agent.findUniqueOrThrow({ where: { id: 'architect' } })
    const minted = await resolveCapabilityClaims({ agent, session: worker, primaryLoc: resolvePrimaryLocation(worker), taskId: null, startedBy: 'agent', onBehalfOfUserId: 'mia' })
    expect(minted.answering).toEqual({ conversationId: worker.conversationId, projectId: 'shop' })
    expect(minted.runner).toEqual({ kind: 'project', projectId: 'shop' })
    expect(minted.permissions.bypassed).toBe(false)
    expect(minted.permissions.neverTools).toEqual(expect.arrayContaining(['write_file', 'edit_file', 'web_fetch', 'web_search']))
    const { claims: renewed } = await renewCapability({ ...minted, siteId: minted.siteId })
    expect(renewed.answering).toEqual(minted.answering)
    expect(renewed.permissions).toEqual(minted.permissions)
    await expect(callOperation('create_task', { kind: 'run', claims: renewed }, { title: 'x' })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(callOperation('remember', { kind: 'run', claims: renewed }, { title: 'x', body: 'y' })).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('the cap', () => {
  it('holds when asks arrive at once at the cap: nobody more is asked', async () => {
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q0', runId: 'run-1' })
    await prisma.agentAskCounter.updateMany({ data: { exchanges: AGENT_EXCHANGE_CAP - 1 } })
    const results = await Promise.allSettled([1, 2, 3].map(i => askAgentOp(runCtx(), { agent: 'architect', question: `q${i}`, runId: 'run-1' })))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect((await prisma.agentAskCounter.findUniqueOrThrow({ where: { taskId: 't1' } })).exchanges).toBe(AGENT_EXCHANGE_CAP)
    expect(await prisma.agentAsk.count()).toBe(2)
  })

  it('is not reset when the person deletes the agent conversation: the next ask continues from the old count', async () => {
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q1', runId: 'run-1' })
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q2', runId: 'run-1' })
    const first = await prisma.agentConversation.findUniqueOrThrow({ where: { askingTaskId: 't1' } })
    await prisma.conversation.delete({ where: { id: first.conversationId } })
    expect(await prisma.agentConversation.count()).toBe(0)
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q3', runId: 'run-1' })
    expect((await prisma.agentAskCounter.findUniqueOrThrow({ where: { taskId: 't1' } })).exchanges).toBe(3)
    const second = await prisma.agentConversation.findUniqueOrThrow({ where: { askingTaskId: 't1' } })
    expect(second.conversationId).not.toBe(first.conversationId)
    await prisma.agentAskCounter.update({ where: { taskId: 't1' }, data: { exchanges: AGENT_EXCHANGE_CAP } })
    await prisma.conversation.delete({ where: { id: second.conversationId } })
    await expect(askAgentOp(runCtx(), { agent: 'architect', question: 'q4', runId: 'run-1' })).rejects.toMatchObject({ code: 'conflict' })
  })
})

describe('asks within the run’s own project', () => {
  it('refuses an ask into another project though the run’s person can access both: nothing made, spent or sent, and nothing written on the task', async () => {
    const err = await askAgentOp(runCtx(), { agent: 'ledger', project: 'PAY', question: 'q', runId: 'run-1' }).catch(e => e)
    expect(err).toMatchObject({ code: 'forbidden', message: expect.stringContaining('You can ask only agents in Storefront') })
    const unnamed = await askAgentOp(runCtx(), { agent: 'ledger', question: 'q', runId: 'run-1' }).catch(e => e)
    expect(unnamed).toMatchObject({ code: 'forbidden', message: expect.stringContaining('You can ask only agents in Storefront') })
    expect(await prisma.agentAsk.count()).toBe(0)
    expect(await prisma.agentConversation.count()).toBe(0)
    expect(await prisma.agentAskCounter.findUnique({ where: { taskId: 't1' } })).toBeNull()
    expect(await prisma.agentSession.count({ where: { sessionType: 'answer' } })).toBe(0)
    expect(err.message + unnamed.message).not.toContain('Payments')
    expect(await prisma.taskComment.count()).toBe(0)
  })

  it('answers one in its own project, named by the agent that gave it, and wakes the run with it', async () => {
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q', runId: 'run-1' })
    const ask = await prisma.agentAsk.findFirstOrThrow()
    expect(ask).toMatchObject({ place: 'project:shop', askingPlace: 'project:shop' })
    const { applyAnswerFrame } = await import('../answers')
    const { addRun } = await import('../../../test/fakes/siteRuntimeStore')
    addRun('site-1', { id: ask.answeringRunId!, outputText: 'They reconcile nightly.' } as never)
    await prisma.task.update({ where: { id: 't1' }, data: { runState: 'RUN_BLOCKED', runStateReason: 'Waiting for an answer from another agent' } })
    await applyAnswerFrame({ runId: ask.answeringRunId!, status: 'COMPLETED' } as never, 'site-1')
    const answered = await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })
    expect(answered.state).toBe('ANSWERED')
    const answer = await prisma.conversationMessage.findUniqueOrThrow({ where: { id: answered.answerMessageId! } })
    expect(answer).toMatchObject({ agentId: 'architect', channelId: null })
    expect((await prisma.task.findUniqueOrThrow({ where: { id: 't1' } })).runState).toBe('RUN_QUEUED')
    // The view names every agent that wrote in it, so the answer is Architect's on screen, not the conversation's agent.
    const view = await conversationViewFor(ask.conversationId, 'mia')
    expect(view.agent?.id).toBe('kernel')
    expect(view.agents?.map(a => a.id).sort()).toEqual(['architect', 'kernel'])
    // Nobody joins it.
    await expect(addPerson(ask.conversationId, 'mia', 'sam')).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('an ask that cannot be answered says why', () => {
  it('is refused up front when no working model serves the asked agent: no exchange, no question, no ask, and nothing written on the task', async () => {
    await prisma.org.updateMany({ data: { defaultConversationProviderId: null, defaultConversationModel: null } })
    await prisma.aiProvider.deleteMany()
    const err = await askAgentOp(runCtx(), { agent: 'architect', question: 'q', runId: 'run-1' }).catch(e => e)
    expect(err).toMatchObject({ code: 'unavailable' })
    expect(err.message).toContain('Storefront has no working model for Architect')
    expect(await prisma.agentAsk.count()).toBe(0)
    expect(await prisma.agentAskCounter.findUnique({ where: { taskId: 't1' } })).toBeNull()
    expect(await prisma.agentSession.count({ where: { sessionType: 'answer' } })).toBe(0)
    expect(await prisma.taskComment.count()).toBe(0)
  })

  it('leaves no agent conversation behind when the first ask is refused: an old site, no model, or the cap met', async () => {
    const ask = () => askAgentOp(runCtx(), { agent: 'architect', question: 'q', runId: 'run-1' }).catch(e => e)
    const before = await prisma.conversation.count()

    await prisma.executionSite.updateMany({ data: { protocolVersion: '1.3' } })
    expect(await ask()).toMatchObject({ code: 'unavailable' })
    expect(await prisma.conversation.count()).toBe(before)
    await prisma.executionSite.updateMany({ data: { protocolVersion: '1.4' } })

    await prisma.agentAskCounter.create({ data: { taskId: 't1', cap: AGENT_EXCHANGE_CAP, exchanges: AGENT_EXCHANGE_CAP } })
    expect(await ask()).toMatchObject({ code: 'conflict' })
    expect(await prisma.conversation.count()).toBe(before)

    await prisma.org.updateMany({ data: { defaultConversationProviderId: null, defaultConversationModel: null } })
    await prisma.aiProvider.deleteMany()
    expect(await ask()).toMatchObject({ code: 'unavailable' })
    expect(await prisma.conversation.count()).toBe(before)
    expect(await prisma.agentConversation.count()).toBe(0)
  })

  it('keeps a fixed reason when the answering run fails, and the card gives it to the run’s person alone', async () => {
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q', runId: 'run-1' })
    const ask = await prisma.agentAsk.findFirstOrThrow()
    const { applyAnswerFrame } = await import('../answers')
    await applyAnswerFrame({ runId: ask.answeringRunId!, status: 'FAILED', error: 'Anthropic 401 invalid x-api-key' } as never, 'site-1', async () => {})
    const failed = await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })
    expect(failed).toMatchObject({ state: 'FAILED', failureReason: 'run_failed' })
    const [forMia] = await getAgentAskCards({ taskId: 't1' }, { user: { id: 'mia' } })
    expect(forMia.failure).toEqual({ reason: 'run_failed', text: expect.stringContaining('Architect') })
    expect(JSON.stringify(forMia)).not.toContain('401')
    const [forSam] = await getAgentAskCards({ taskId: 't1' }, { user: { id: 'sam' } })
    expect(forSam.failure).toBeNull()
  })
})

describe("an ask needs the run's person to work in the project", () => {
  const nothingAsked = async () => {
    expect(await prisma.agentAsk.count()).toBe(0)
    expect(await prisma.agentConversation.count()).toBe(0)
    expect(await prisma.agentAskCounter.findUnique({ where: { taskId: 't1' } })).toBeNull()
    expect(await prisma.agentSession.count({ where: { sessionType: 'answer' } })).toBe(0)
  }

  it.each([
    ['its Viewer', () => prisma.projectMember.update({ where: { projectId_userId: { projectId: 'shop', userId: 'mia' } }, data: { role: 'VIEWER' } })],
    ['taken out of it', () => prisma.projectMember.delete({ where: { projectId_userId: { projectId: 'shop', userId: 'mia' } } })],
  ])('is refused when the person is %s: nothing made, spent or sent', async (_who, change) => {
    await change()
    await expect(askAgentOp(runCtx(), { agent: 'architect', question: 'q', runId: 'run-1' })).rejects.toMatchObject({ code: 'forbidden' })
    await nothingAsked()
  })

  it('is refused at the next ask once the person is made a Viewer mid-run', async () => {
    await askAgentOp(runCtx(), { agent: 'architect', question: 'q1', runId: 'run-1' })
    await prisma.projectMember.update({ where: { projectId_userId: { projectId: 'shop', userId: 'mia' } }, data: { role: 'VIEWER' } })
    await expect(askAgentOp(runCtx(), { agent: 'architect', question: 'q2', runId: 'run-1' })).rejects.toMatchObject({ code: 'forbidden' })
    expect(await prisma.agentAsk.count()).toBe(1)
  })
})
