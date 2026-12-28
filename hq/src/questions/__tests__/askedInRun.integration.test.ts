/**
 * An Agenthix agent asks a person during a run of a task (Home and Questions spec, Q14), against the real test database: the task
 * waits when that run ends, is started once by what came of its questions, and gives each to one run. The runner and
 * the site are the shared fakes.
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
vi.mock('../../server/controlplane/capabilityRun', () => ({ runOfCapability: async (_c: unknown, runId: string) => (runId === 'run-1' ? { id: runId } : null) }))

import { prisma } from '../../test/db'
import * as runner from '../../test/fakes/TaskRunner'
import { createAgent, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'
import { WAITING_FOR_ANSWER_REASON, WAITING_FOR_ANSWER_RUN_REFUSAL, WAITING_FOR_PERSON_REASON } from '../../agents/taskExecutionReasons'
import { answersAwaitedBy, markWakeTaken, wakeIfAnswered, wakeInputFor } from '../../conversations/agentConversations/wake'
import { assignAgent, makeTask } from '../../projects/__tests__/projectsHarness'
import { runTask } from '../../projects/actions'
import { removeProjectMember, setProjectAccessLevel } from '../../projects/memberActions'
import { removePerson } from '../../settings/leaving'
import { closeProject, reopenProject } from '../../projects/closeProject'
import { changeOwner } from '../../projects/owner/changeOwner'
import { personActor } from '../../projects/taskActivity'
import { getTaskActivity } from '../../projects/taskActivityQueries'
import { dismissTaskRun } from '../../projects/dismissTaskRun'
import { withExecutionState } from '../../projects/executionState'
import { callOperation } from '../../server/controlplane/operations'
import type { CallerContext } from '../../server/controlplane/types'
import { answerQuestion, dismissQuestion, getTaskQuestions, questionNotForMe, reopenMyQuestion } from '../operations'
import { OPEN_MAX } from '../runToolOps'

const as = (id: string) => ({ user: { id }, entities: { Task: prisma.task, Agent: prisma.agent } }) as never
const ENDED = { status: 'COMPLETED' } as never
let avery: string, blake: string, viewer: string, project: string, writer: string, task: string

beforeEach(async () => {
  runner.startedTasks.length = 0
  ;[avery, blake, viewer] = (await Promise.all(['Avery', 'Blake', 'Vic'].map(displayName => createUserWithRole('MEMBER', { displayName })))).map(u => u!.id) as [string, string, string]
  project = (await createProject({ accessLevel: 'PRIVATE' })).id
  for (const id of [avery, blake]) await joinProjectAs(project, id, 'MEMBER')
  await joinProjectAs(project, viewer, 'VIEWER')
  writer = (await createAgent({ name: 'Writer' })).id
  await assignAgent(project, writer)
  task = (await makeTask(project, { onBehalfOfUserId: avery, assignedAgentId: writer })).id
  await prisma.task.update({ where: { id: task }, data: { ...withExecutionState({ runState: 'RUN_ACTIVE' }), runStartedBy: 'person', runOnBehalfOfUserId: blake } })
})

/** Blake started the run, on Avery's task. */
const inRun = (over: Record<string, unknown> = {}): CallerContext =>
  ({ kind: 'run', claims: { agentId: writer, sessionId: 's1', taskId: task, projectId: project, userId: blake, onBehalfOfUserId: blake, startedBy: 'person', ...over } }) as unknown as CallerContext
const ask = (args: Record<string, unknown> = {}, ctx = inRun()) =>
  callOperation('ask_question', ctx, { question: 'Which plan?', why: 'The page names one.', runId: 'run-1', ...(args.holdsUpWork === false ? {} : { heldUpMinutes: 60 }), ...args }) as Promise<{ id: string; holdsUpWork: boolean; next: string }>
const row = () => prisma.task.findUniqueOrThrow({ where: { id: task } })
/** What taskStatusListener.ts writes when the run ends. */
async function ends() {
  const awaited = await answersAwaitedBy(task, ENDED)
  await prisma.task.update({ where: { id: task }, data: withExecutionState({ runState: awaited?.runState ?? 'RUN_NONE', runStateReason: awaited?.reason ?? null }, !awaited) })
  if (awaited) await wakeIfAnswered(task)
  return awaited?.reason ?? null
}

describe('a question asked in a run @SC-2660', () => {
  it('says how much work waits for it, or that none does, and is not asked otherwise', async () => {
    const asks = (more: object) => callOperation('ask_question', inRun(), { question: 'Which plan?', why: 'The page names one.', runId: 'run-1', ...more }) as Promise<{ id: string }>
    await expect(asks({})).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('heldUpMinutes') })
    expect(await prisma.question.count({ where: { taskId: task } })).toBe(0)
    const held = await asks({ heldUpMinutes: 90 }), free = await asks({ holdsUpWork: false })
    expect(await prisma.question.findUniqueOrThrow({ where: { id: held.id } })).toMatchObject({ holdsUpWork: true, heldUpMinutes: 90 })
    expect(await prisma.question.findUniqueOrThrow({ where: { id: free.id } })).toMatchObject({ holdsUpWork: false, heldUpMinutes: null })
  })

  it('is about its task, for the person the run is for, and says which agent asked', async () => {
    const { id, next } = await ask()
    expect(next).toContain('End your turn')
    expect(await prisma.question.findUniqueOrThrow({ where: { id } })).toMatchObject({ taskId: task, projectId: project, forUserId: blake, askedByAgentId: writer, askedByUserId: null, connectionId: null, holdsUpWork: true })
    expect(await prisma.notification.count({ where: { type: 'question', subjectKey: id, userId: blake } })).toBe(1)
    expect(await getTaskQuestions({ taskId: task }, as(avery))).toMatchObject([{ askedBy: 'Writer', askedAt: null, forMe: false }])
  })

  it('names another person who sees the project, and nobody else', async () => {
    const { id } = await ask({ forPerson: viewer })
    expect(await prisma.question.findUniqueOrThrow({ where: { id } })).toMatchObject({ forUserId: viewer })
    const stranger = (await createUserWithRole('MEMBER'))!.id
    await expect(ask({ forPerson: stranger })).rejects.toMatchObject({ code: 'not_found' })
  })

  it('is refused outside a run of a task, from another run, in a run that answers an agent, and past the limit', async () => {
    await expect(ask({}, inRun({ taskId: undefined }))).rejects.toMatchObject({ code: 'forbidden' })
    await expect(ask({ runId: 'run-0' })).rejects.toMatchObject({ code: 'invalid' })
    expect(await prisma.question.count()).toBe(0)
    for (let i = 0; i < OPEN_MAX; i++) await ask()
    await expect(ask()).rejects.toMatchObject({ code: 'conflict' })
  })
})

describe('the task @SC-2660', () => {
  it('waits when the run ends, and once each question is settled one run carries on, for the same person', async () => {
    const first = await ask(), second = await ask({ question: 'Which price?', forPerson: avery })
    expect(await ends()).toBe(WAITING_FOR_PERSON_REASON)
    expect(await row()).toMatchObject({ runState: 'RUN_BLOCKED', executionState: 'NEEDS_YOU' })
    await expect(runTask({ taskId: task }, as(avery))).rejects.toMatchObject({ statusCode: 409, message: WAITING_FOR_ANSWER_RUN_REFUSAL })

    // One of two: it still waits, and that answer can be taken back.
    expect(await answerQuestion({ questionId: first.id, text: 'The yearly one' }, as(blake))).toMatchObject({ mayUndo: true })
    expect((await row()).runState).toBe('RUN_BLOCKED')
    await reopenMyQuestion({ questionId: first.id }, as(blake))
    await answerQuestion({ questionId: first.id, text: 'The monthly one' }, as(blake))
    expect(runner.startedTasks).toEqual([])

    expect(await dismissQuestion({ questionId: second.id }, as(avery))).toMatchObject({ mayUndo: false })
    expect(runner.startedTasks).toHaveLength(1)
    expect(await row()).toMatchObject({ runState: 'RUN_QUEUED', queuedByUserId: blake })
    for (const [q, who] of [[first.id, blake], [second.id, avery]] as const) await expect(reopenMyQuestion({ questionId: q }, as(who))).rejects.toMatchObject({ statusCode: 409 })
    await wakeIfAnswered(task)
    expect(runner.startedTasks).toHaveLength(1)

    const given = await wakeInputFor(task, blake)
    expect(given).toMatchObject({ carriesOn: true, questionIds: [first.id, second.id] })
    expect(given!.text).toContain('The monthly one')
    expect(given!.text).toContain('dismissed it')
    // A start that failed gives them again; one the site took gives them once.
    expect(await wakeInputFor(task, blake)).not.toBeNull()
    await markWakeTaken(task, given, blake)
    expect(await wakeInputFor(task, blake)).toBeNull()
    expect(await ends()).toBeNull()
  })

  it('carries on by itself when the answer came while the run was going', async () => {
    const { id } = await ask()
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(blake))
    expect(runner.startedTasks).toEqual([])
    await ends()
    expect(runner.startedTasks).toHaveLength(1)
  })

  it('does not wait for an answer the run read itself, nor for one it can do without', async () => {
    const { id } = await ask()
    await questionNotForMe({ questionId: id }, as(blake))
    expect(await callOperation('read_answers', inRun(), {})).toMatchObject({ answers: [{ came: 'notTheirs' }], stillWaits: false })
    const spare = await ask({ holdsUpWork: false })
    expect(await ends()).toBeNull()
    await answerQuestion({ questionId: spare.id, text: 'Later' }, as(blake))
    expect(runner.startedTasks).toEqual([])
    expect(await wakeInputFor(task, avery)).toMatchObject({ carriesOn: false, questionIds: [spare.id] })
  })

  it('is not held up by what a connection asked about it', async () => {
    await prisma.question.create({ data: { projectId: project, taskId: task, forUserId: avery, askedByUserId: avery, connectionId: 'c1', viaConnection: 'Codex', title: 'Q', why: 'W', holdsUpWork: true } })
    expect(await ends()).toBeNull()
  })

  it('stops waiting when somebody says so: the question stays open, and its answer goes to the next run', async () => {
    const { id } = await ask()
    await ends()
    await dismissTaskRun({ taskId: task }, as(avery))
    expect(await row()).toMatchObject({ runState: 'RUN_NONE', runStateReason: null })
    expect(await prisma.question.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: 'OPEN', holdsUpWork: false })
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(blake))
    expect(runner.startedTasks).toEqual([])
    expect((await wakeInputFor(task, avery))?.text).toContain('Yearly')
  })

  it('given another owner while it waits, still carries on for the person whose run asked', async () => {
    await prisma.task.update({ where: { id: task }, data: { runOnBehalfOfUserId: avery } })
    const { id } = await ask({}, inRun({ userId: avery, onBehalfOfUserId: avery }))
    await ends()
    await changeOwner({ taskId: task, toUserId: blake, actor: personActor(avery), byUserId: avery })
    expect(await row()).toMatchObject({ onBehalfOfUserId: blake, runState: 'RUN_BLOCKED' })
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(avery))
    expect(runner.startedTasks).toHaveLength(1)
    expect(await row()).toMatchObject({ runState: 'RUN_QUEUED', queuedByUserId: avery })
  })

  it('says in its activity which agent asked whom', async () => {
    const { id } = await ask()
    expect(await getTaskActivity({ taskId: task }, as(blake))).toContainEqual(expect.objectContaining({ kind: 'QUESTION_ASKED', name: 'Writer', detail: expect.objectContaining({ questionId: id, forName: 'You' }) }))
  })

  it('is let go of when its agent was taken off while it waited', async () => {
    const { id } = await ask()
    await ends()
    await prisma.task.update({ where: { id: task }, data: { assignedAgentId: null } })
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(blake))
    expect(await row()).toMatchObject({ runState: 'RUN_NONE' })
    expect(runner.startedTasks).toEqual([])
  })

  it('waits for the person once the agent it also asked has answered', async () => {
    await ask()
    await prisma.task.update({ where: { id: task }, data: withExecutionState({ runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_ANSWER_REASON }) })
    await wakeIfAnswered(task)
    expect((await row()).runStateReason).toBe(WAITING_FOR_PERSON_REASON)
    expect(runner.startedTasks).toEqual([])
  })
})

/** Blake started the run on Avery's task, which asked Vic, who only sees the project's tasks. */
describe('someone who can answer no more @SC-2660', () => {
  const admin = async () => { const a = (await createUserWithRole('ADMIN'))!.id; await joinProjectAs(project, a, 'ADMIN'); return a }
  const WAIT = { kind: 'wait' as const }

  it('removed from the project, has what they were asked go back to the agent, and the task carries on', async () => {
    const boss = await admin()
    const { id } = await ask({ forPerson: viewer })
    expect(await ends()).toBe(WAITING_FOR_PERSON_REASON)
    await removeProjectMember({ projectId: project, userId: viewer, openTasks: WAIT }, as(boss))
    expect(await prisma.question.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: 'NOT_THEIRS' })
    expect(await prisma.notification.count({ where: { type: 'question', subjectKey: id, userId: viewer, status: { in: ['UNREAD', 'READ'] as never } } })).toBe(0)
    expect(runner.startedTasks).toHaveLength(1)
    expect(await row()).toMatchObject({ runState: 'RUN_QUEUED', queuedByUserId: blake, ownerUnread: false })
  })

  it('has it stay theirs while the project is open to them', async () => {
    const boss = await admin()
    await prisma.project.update({ where: { id: project }, data: { accessLevel: 'OPEN' } })
    const { id } = await ask({ forPerson: viewer })
    await ends()
    await removeProjectMember({ projectId: project, userId: viewer, openTasks: WAIT }, as(boss))
    expect((await prisma.question.findUniqueOrThrow({ where: { id } })).state).toBe('OPEN')
    await setProjectAccessLevel({ projectId: project, accessLevel: 'PRIVATE' }, as(boss))
    expect((await prisma.question.findUniqueOrThrow({ where: { id } })).state).toBe('NOT_THEIRS')
    expect(runner.startedTasks).toHaveLength(1)
  })

  it('who left the organisation has theirs go back too, a connection’s with them', async () => {
    const boss = await admin()
    await prisma.project.update({ where: { id: project }, data: { accessLevel: 'OPEN' } })
    const { id } = await ask({ forPerson: viewer })
    const chat = await prisma.question.create({ data: { projectId: project, forUserId: viewer, askedByUserId: avery, viaConnection: 'Codex', title: 'Which name?', why: 'It waits.' } })
    await ends()
    await removePerson({ userId: viewer, openTasks: [], nextAdmins: [] } as never, as(boss))
    for (const q of [id, chat.id]) expect((await prisma.question.findUniqueOrThrow({ where: { id: q } })).state).toBe('NOT_THEIRS')
    expect(runner.startedTasks).toHaveLength(1)
  })

  it.each([['while the task waits', true], ['while its run is going', false]])('when whoever started the run leaves %s, its owner reads the task before their access is used', async (_when, waitsFirst) => {
    const boss = await admin()
    const { id } = await ask({ forPerson: viewer })
    if (waitsFirst) await ends()
    await removeProjectMember({ projectId: project, userId: blake, openTasks: WAIT }, as(boss))
    if (!waitsFirst) await ends()
    expect((await row()).runState).toBe('RUN_BLOCKED')
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(viewer))
    expect(await row()).toMatchObject({ runState: 'RUN_QUEUED', runOnBehalfOfUserId: null, ownerUnread: true })
  })

  it('in a closed project has everything wait as it is, and the task carries on once it is reopened', async () => {
    const boss = await admin()
    const { id } = await ask({ forPerson: viewer })
    await ends()
    await closeProject({ projectId: project }, as(boss))
    await removePerson({ userId: viewer, openTasks: [], nextAdmins: [] } as never, as(boss))
    expect((await prisma.question.findUniqueOrThrow({ where: { id } })).state).toBe('OPEN')
    expect(await row()).toMatchObject({ runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_PERSON_REASON })
    await reopenProject({ projectId: project }, as(boss))
    expect((await prisma.question.findUniqueOrThrow({ where: { id } })).state).toBe('NOT_THEIRS')
    expect(runner.startedTasks).toHaveLength(1)
  })

  it('and whoever started the run gone, a new owner chosen meanwhile reads the task first: the last owner’s access is not used', async () => {
    const boss = await admin(), cam = (await createUserWithRole('MEMBER', { displayName: 'Cam' }))!.id
    await joinProjectAs(project, cam, 'MEMBER')
    const { id } = await ask({ forPerson: viewer })
    await removeProjectMember({ projectId: project, userId: blake, openTasks: WAIT }, as(boss))
    await changeOwner({ taskId: task, toUserId: cam, actor: personActor(cam), byUserId: cam })
    await ends()
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(viewer))
    expect(await row()).toMatchObject({ runState: 'RUN_QUEUED', runOnBehalfOfUserId: null, onBehalfOfUserId: cam, ownerUnread: true })
  })

  it('archived meanwhile, it stops waiting and starts nothing when its question is answered', async () => {
    const { id } = await ask({ forPerson: viewer })
    await ends()
    await prisma.task.update({ where: { id: task }, data: { archived: true } })
    await answerQuestion({ questionId: id, text: 'Yearly' }, as(viewer))
    expect(await row()).toMatchObject({ runState: 'RUN_NONE', runStateReason: null })
    expect(runner.startedTasks).toHaveLength(0)
  })
})
