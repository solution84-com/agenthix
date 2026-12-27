/**
 * A way out of waiting for another agent's answer that loses nothing silently (agent conversations; round 2):
 * Dismiss on a task that waits becomes *stop waiting*. Each open ask is cancelled as the person's act (its answering
 * run stopped, the fixed reason `stopped`, nothing kept to be given to the task), and only then does the task stop
 * waiting. An answer that comes late is not delivered into the task. Run stays refused while it waits. Against the
 * real test database; the site is the shared fake.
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

import { ensureHqSigningKey } from '../../../server/identity/signingKeyService'
import { site } from '../../../server/identity/__tests__/capabilityFixtures'
import { createProject, createTestTask } from '../../../test/factories'
import { writePackage } from '../../../packages/packageStore'
import { writeAgentContent } from '../../../packages/agentPackageService'
import { createProvider, setOrgDefaults } from '../../../routing/__tests__/routingFixtures'
import { WAITING_FOR_ANSWER_REASON, WAITING_FOR_ANSWER_RUN_REFUSAL } from '../../../agents/taskExecutionReasons'
import { dismissTaskRun } from '../../../projects/dismissTaskRun'
import { runTask } from '../../../projects/actions'
import * as siteStore from '../../../test/fakes/siteRuntimeStore'
import * as runnerFake from '../../../test/fakes/TaskRunner'
import { askAgentOp } from '../askAgent'
import { applyAnswerFrame } from '../answers'
import { questionsOnReopen } from '../../../questions/unseen'

async function seed() {
  const s = await site('site-1', true)
  await prisma.executionSite.update({ where: { id: s.id }, data: { protocolVersion: '1.4' } })
  for (const id of ['mia', 'sam']) await prisma.user.create({ data: { id, displayName: id } })
  await createProject({ id: 'shop', name: 'Storefront', key: 'QR', executionSiteId: s.id })
  await createProject({ id: 'pay', name: 'Payments', key: 'PAY', executionSiteId: s.id })
  await prisma.projectMember.createMany({ data: [{ projectId: 'shop', userId: 'mia' }, { projectId: 'pay', userId: 'mia' }, { projectId: 'shop', userId: 'sam' }] })
  for (const [id, name] of [['kernel', 'Kernel'], ['architect', 'Architect']]) await prisma.agent.create({ data: { id, name, handle: id, approval: 'bypassed' } })
  await prisma.projectAgent.createMany({ data: [{ projectId: 'shop', agentId: 'kernel' }, { projectId: 'shop', agentId: 'architect' }] })
  await writePackage({ kind: 'platform', key: 'platform', files: [], updatedById: null })
  for (const id of ['kernel', 'architect']) await writeAgentContent(id, { instructions: 'Answer from what you can read.', skillFiles: [] }, null)
  await createTestTask({ data: { id: 't1', title: 'Checkout', projectId: 'shop', number: 14, onBehalfOfUserId: 'mia', assignedAgentId: 'kernel' } })
  const provider = await createProvider({ vendor: 'anthropic' })
  await setOrgDefaults({ conversation: { providerId: provider.id, model: 'claude-haiku-4-5' } })
}

const runCtx = () => ({ kind: 'run' as const, claims: { taskId: 't1', projectId: 'shop', agentId: 'kernel', sessionId: 'task-session', siteId: 'site-1', onBehalfOfUserId: 'mia', userId: 'mia', startedBy: 'person' } as never })
const ctx = (id: string) => ({ user: { id }, entities: { Task: prisma.task, Agent: prisma.agent } }) as never
const task = () => prisma.task.findUniqueOrThrow({ where: { id: 't1' } })

/** Kernel's run on QR-14 asked Architect in Storefront, ended its turn, and the task waits. */
async function waiting() {
  await askAgentOp(runCtx(), { agent: 'architect', question: 'How are payments reconciled?', runId: 'run-1' })
  const ask = await prisma.agentAsk.findFirstOrThrow()
  siteStore.addRun('site-1', { id: ask.answeringRunId!, status: 'RUNNING', outputText: 'Nightly.' } as never)
  await prisma.task.update({ where: { id: 't1' }, data: { runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON } })
  return ask
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  siteStore.cancelledRuns.length = 0
  runnerFake.startedTasks.length = 0
  await seed()
  await ensureHqSigningKey()
})

describe('stop waiting for another agent’s answer @SC-2295', () => {
  it('Run stays refused while the task waits', async () => {
    await waiting()
    await expect(runTask({ taskId: 't1' }, ctx('sam'))).rejects.toMatchObject({ statusCode: 409, message: WAITING_FOR_ANSWER_RUN_REFUSAL })
  })

  it('releases a stuck ask: the ask is cancelled as the person’s act, its run stopped, then the task stops waiting', async () => {
    const ask = await waiting()
    await dismissTaskRun({ taskId: 't1' }, ctx('sam'))
    expect(await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })).toMatchObject({
      state: 'CANCELLED', failureReason: 'stopped', decidedById: 'sam', deliveredAt: expect.any(Date),
    })
    expect(siteStore.cancelledRuns).toEqual([expect.objectContaining({ siteId: 'site-1', runId: ask.answeringRunId })])
    expect(await task()).toMatchObject({ runState: 'RUN_NONE', runStateReason: null })
    expect(runnerFake.startedTasks).toEqual([])
  })

  it('and in a project closed meanwhile it goes on waiting, and carries on once when it is reopened', async () => {
    const ask = await waiting()
    await prisma.project.update({ where: { id: 'shop' }, data: { closedAt: new Date() } })
    await applyAnswerFrame({ runId: ask.answeringRunId!, status: 'CANCELLED' } as never, 'site-1')
    expect(await task()).toMatchObject({ runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON })
    expect(runnerFake.startedTasks).toEqual([])
    await prisma.project.update({ where: { id: 'shop' }, data: { closedAt: null } })
    await questionsOnReopen('shop')
    expect(runnerFake.startedTasks).toHaveLength(1)
  })

  it('an answer that comes late is not delivered into the task, nor wakes it', async () => {
    const ask = await waiting()
    await dismissTaskRun({ taskId: 't1' }, ctx('mia'))
    const before = await prisma.conversationMessage.count({ where: { conversationId: ask.conversationId } })
    await applyAnswerFrame({ runId: ask.answeringRunId!, status: 'COMPLETED' } as never, 'site-1')
    expect(await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })).toMatchObject({ state: 'CANCELLED', answerMessageId: null })
    expect(await prisma.conversationMessage.count({ where: { conversationId: ask.conversationId, kind: 'TEXT' } })).toBeLessThanOrEqual(before)
    expect((await task()).runState).toBe('RUN_NONE')
    expect(runnerFake.startedTasks).toEqual([])
    // A run started afterwards is given nothing of it.
    const { wakeInputFor } = await import('../wake')
    expect(await wakeInputFor('t1', 'mia')).toBeNull()
  })

  it('takes an answer already back off the task: a run started afterwards is given nothing of it', async () => {
    const ask = await waiting()
    await applyAnswerFrame({ runId: ask.answeringRunId!, status: 'COMPLETED' } as never, 'site-1', async () => {})
    expect((await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })).state).toBe('ANSWERED')
    await dismissTaskRun({ taskId: 't1' }, ctx('mia'))
    expect((await prisma.agentAsk.findUniqueOrThrow({ where: { id: ask.id } })).deliveredAt).not.toBeNull()
    const { wakeInputFor } = await import('../wake')
    expect(await wakeInputFor('t1', 'mia')).toBeNull()
    expect((await task()).runState).toBe('RUN_NONE')
  })
})
