/**
 * Questions whose task or asker is gone or done with, against the real test database: a task moved to Done or back to
 * Backlog starts no run, one whose answer never woke it is started when hq starts, and a question nobody can read the
 * answer of is withdrawn. The runner and the site are the shared fakes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/controlplane/capabilityRun', () => ({ runOfCapability: async (_c: unknown, runId: string) => ({ id: runId }) }))

import type { TaskState } from '@prisma/client'
import { prisma } from '../../test/db'
import * as runner from '../../test/fakes/TaskRunner'
import { createAgent, createProject, createUserWithRole, joinProjectAs, taskTypeOf } from '../../test/factories'
import { answersAwaitedBy, wakeIfAnswered, wakeInputFor } from '../../conversations/agentConversations/wake'
import { createConnection, revokeConnection } from '../../connections/operations'
import { assignAgent, columnOfState, makeTask } from '../../projects/__tests__/projectsHarness'
import { deleteTask } from '../../projects/actions'
import { withExecutionState } from '../../projects/executionState'
import { setTaskState } from '../../projects/taskColumnService'
import { callOperation } from '../../server/controlplane/operations'
import type { CallerContext } from '../../server/controlplane/types'
import { removePerson } from '../../settings/leaving'
import type { ConnectionGroup } from '../../shared/connections'
import { answerQuestion, getMyQuestions } from '../operations'
import { waitsForPeople } from '../waiting'

const as = (id: string) => ({ user: { id }, entities: { Task: prisma.task, Agent: prisma.agent } }) as never
let avery: string, blake: string, project: string, writer: string, task: string

/** Blake started the run, on Avery's task, a minute ago. */
beforeEach(async () => {
  runner.startedTasks.length = 0
  ;[avery, blake] = (await Promise.all(['Avery', 'Blake'].map(displayName => createUserWithRole('MEMBER', { displayName })))).map(u => u!.id) as [string, string]
  project = (await createProject({ accessLevel: 'PRIVATE' })).id
  for (const id of [avery, blake]) await joinProjectAs(project, id, 'MEMBER')
  writer = (await createAgent({ name: 'Writer' })).id
  await assignAgent(project, writer)
  task = (await makeTask(project, { onBehalfOfUserId: avery, assignedAgentId: writer })).id
  await prisma.task.update({ where: { id: task }, data: { ...withExecutionState({ runState: 'RUN_ACTIVE' }), runId: 'run-1', runStartedBy: 'person', runOnBehalfOfUserId: blake } })
  await prisma.runResult.create({ data: { runId: 'run-1', siteId: 's', sessionId: 's1', taskId: task, number: 1, stated: false, createdAt: new Date(Date.now() - 60_000) } })
})

const inRun = () => ({ kind: 'run', claims: { agentId: writer, sessionId: 's1', taskId: task, projectId: project, userId: blake, onBehalfOfUserId: blake, startedBy: 'person' } }) as unknown as CallerContext
const ask = () => callOperation('ask_question', inRun(), { question: 'Which plan?', why: 'The page names one.', runId: 'run-1', heldUpMinutes: 60 }) as Promise<{ id: string }>
const answer = (questionId: string) => answerQuestion({ questionId, text: 'Yearly' }, as(blake))
const row = () => prisma.task.findUniqueOrThrow({ where: { id: task } })
const question = (id: string) => prisma.question.findUniqueOrThrow({ where: { id } })
const notices = async (id: string) => (await prisma.notification.findMany({ where: { type: 'question', subjectKey: id } })).map(n => n.status)
/** In one of the four task states before its run began. */
const startsIn = async (state: TaskState) =>
  prisma.task.update({ where: { id: task }, data: { typeId: await taskTypeOf(project), columnId: await columnOfState(project, state), state, doneAt: state === 'DONE' ? new Date(Date.now() - 3_600_000) : null } })
/** What taskStatusListener.ts writes when the run ends. */
async function ends() {
  const awaited = await answersAwaitedBy(task, { status: 'COMPLETED' } as never)
  await prisma.task.update({ where: { id: task }, data: withExecutionState({ runState: awaited?.runState ?? 'RUN_NONE', runStateReason: awaited?.reason ?? null }, !awaited) })
  if (awaited) await wakeIfAnswered(task)
}

describe('a task moved out of the work while its question waits @SC-2660', () => {
  it.each([
    ['DONE', 'while it waits'], ['BACKLOG', 'while it waits'], ['DONE', 'while its run goes'], ['BACKLOG', 'while its run goes'],
  ] as const)('to %s %s: the answer starts nothing, and goes to its next run', async (state, when) => {
    await startsIn('IN_PROGRESS')
    const { id } = await ask()
    if (when === 'while it waits') await ends()
    await setTaskState(task, state)
    if (when === 'while its run goes') await ends()
    await answer(id)
    expect(runner.startedTasks).toEqual([])
    expect(await row()).toMatchObject({ state, runState: 'RUN_NONE', runStateReason: null })
    expect((await wakeInputFor(task, blake))?.text).toContain('Yearly')
  })

  it('carries on when it is moved back before the answer', async () => {
    await startsIn('IN_PROGRESS')
    const { id } = await ask()
    await ends()
    await setTaskState(task, 'DONE')
    await setTaskState(task, 'IN_PROGRESS')
    await answer(id)
    expect(runner.startedTasks).toHaveLength(1)
  })

  it.each(['DONE', 'BACKLOG'] as const)('carries on when it was run in %s and stayed there', async (state) => {
    await startsIn(state)
    const { id } = await ask()
    await ends()
    await answer(id)
    expect(runner.startedTasks).toHaveLength(1)
  })
})

describe('when hq starts @SC-2660', () => {
  const start = async () => (await import('../../conversations/agentConversations/wake')).wakeWaiting()

  it('starts a task whose answer was stored and never woke it, once', async () => {
    const { id } = await ask()
    await ends()
    await prisma.question.update({ where: { id }, data: { state: 'ANSWERED', answerText: 'Yearly', settledAt: new Date() } })
    await start()
    await start()
    expect(runner.startedTasks).toHaveLength(1)
    expect(await row()).toMatchObject({ runState: 'RUN_QUEUED', queuedByUserId: blake })
  })

  it('leaves a task alone whose question is still open', async () => {
    await ask()
    await ends()
    await start()
    expect(runner.startedTasks).toEqual([])
    expect((await row()).runState).toBe('RUN_BLOCKED')
  })
})

describe('a deleted task @SC-2660', () => {
  it('takes what its run asked with it, and leaves what a connection asked about it', async () => {
    const { id } = await ask()
    const chat = await prisma.question.create({ data: { projectId: project, taskId: task, forUserId: blake, askedByUserId: avery, connectionId: 'c1', viaConnection: 'Codex', title: 'Q', why: 'W' } })
    await ends()
    expect(await notices(id)).toEqual(['unread'])
    await deleteTask({ taskId: task }, as(avery))
    expect((await getMyQuestions(undefined, as(blake))).map(q => q.id)).toEqual([chat.id])
    expect(await question(id)).toMatchObject({ state: 'WITHDRAWN', withdrawnReason: 'Its task was deleted' })
    expect(await notices(id)).toEqual(['handled'])
  })
})

describe('a connection that ended @SC-2657', () => {
  async function connect(userId: string, name: string) {
    const { connection } = await createConnection({ name, groups: ['read', 'change_tasks'] }, as(userId))
    const ctx: CallerContext = { kind: 'connection', connection: { connectionId: connection.id, name, userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['read', 'change_tasks']), projectIds: null } }
    const asks = async (forPerson: string) => (await callOperation('ask_question', ctx, { taskId: task, question: 'Which name?', why: 'The sign waits.', heldUpMinutes: 30, forPerson }) as { id: string }).id
    return { id: connection.id, asks }
  }

  it('revoked, has its open questions withdrawn, with why, and no others', async () => {
    const codex = await connect(avery, 'Codex'), other = await connect(avery, 'Other')
    const mine = await codex.asks(avery), theirs = await codex.asks(blake), answered = await codex.asks(blake), kept = await other.asks(avery)
    await answer(answered)
    await revokeConnection({ id: codex.id }, as(avery))
    for (const id of [mine, theirs]) {
      expect(await question(id)).toMatchObject({ state: 'WITHDRAWN', withdrawnReason: 'The connection that asked was revoked' })
      expect(await notices(id)).toEqual(['handled'])
    }
    expect((await question(answered)).state).toBe('ANSWERED')
    expect(await getMyQuestions(undefined, as(blake))).toEqual([])
    expect((await getMyQuestions(undefined, as(avery))).map(q => q.id)).toEqual([kept])
    expect((await waitsForPeople([task], blake)).get(task)?.you ?? false).toBe(false)
  })

  it('has them withdrawn in a closed project too, so none comes back with it', async () => {
    const codex = await connect(avery, 'Codex')
    const id = await codex.asks(blake)
    await prisma.project.update({ where: { id: project }, data: { closedAt: new Date() } })
    await revokeConnection({ id: codex.id }, as(avery))
    expect((await question(id)).state).toBe('WITHDRAWN')
  })

  it('ended by its person leaving, has what it asked other people withdrawn', async () => {
    const boss = (await createUserWithRole('ADMIN'))!.id
    await joinProjectAs(project, boss, 'ADMIN')
    const id = await (await connect(blake, 'Codex')).asks(avery)
    await removePerson({ userId: blake, openTasks: [], nextAdmins: [] } as never, as(boss))
    expect(await question(id)).toMatchObject({ state: 'WITHDRAWN' })
    expect(await getMyQuestions(undefined, as(avery))).toEqual([])
  })
})
