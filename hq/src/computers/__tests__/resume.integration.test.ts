/** What happens to an agent that was told to wait for a Computer, once it runs. Against Postgres. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createConversation, createProject, createSession, createTestTask, createUserWithRole } from '../../test/factories'

const again = vi.hoisted(() => vi.fn(async () => true))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../branches/clashAsk', () => ({ runTaskAgain: again }))

import { releaseComputer } from '../line'
import { computersPass, type SiteAsk } from '../turns'
import { WAITING_FOR_PERSON_REASON } from '../../agents/taskExecutionReasons'
import { tellOfComputers } from '../notices'
import { computerOf, joinComputer, usedNow } from '../uses'

async function waits(withTask: boolean) {
  const person = await createUserWithRole('MEMBER')
  const project = await createProject({ name: 'Shop' })
  const conversation = withTask ? null : await createConversation({ openedById: person.id })
  const task = withTask ? await createTestTask({ data: { projectId: project.id, number: 1, title: 'Fix', onBehalfOfUserId: person.id } }) : null
  const session = await createSession({ userId: person.id, conversationId: conversation?.id ?? null, taskId: task?.id ?? null })
  if (task) await prisma.task.update({ where: { id: task.id }, data: { assignedAgentId: session.agentId } })
  const computer = await prisma.computer.create({ data: { projectId: project.id, executionSiteId: project.executionSiteId!, askedForUserId: person.id } })
  const user = { sessionId: session.id, agentId: session.agentId, person: person.id, projectId: project.id, may: { state: 'always' as const, approvedAt: null } }
  await joinComputer(computer, user)
  const runs = () => prisma.computer.update({ where: { id: computer.id }, data: { state: 'RUNNING', startedAt: new Date(), lastUsedAt: new Date() } })
  return { person, conversation, task, user, computer, runs }
}
const told = () => prisma.notification.findMany({ where: { type: 'computer_ready', status: { in: ['unread', 'read'] } } })

beforeEach(async () => {
  again.mockClear()
  await prisma.org.create({ data: { name: 'Org', computersOn: true } })
})

describe('an agent that waited for a Computer @SC-2650', () => {
  it('goes on with its task once it runs, once, as the same person\'s', async () => {
    const { task, person, runs } = await waits(true)
    await tellOfComputers()
    expect(again).not.toHaveBeenCalled()
    await runs()
    await tellOfComputers()
    await tellOfComputers()
    expect(again.mock.calls).toEqual([[task!.id, person.id, expect.stringContaining('Computer')]])
    expect(await prisma.taskComment.count({ where: { taskId: task!.id, authorType: 'AGENT' } })).toBe(1)
  })

  it('does not say that it goes on where it does not', async () => {
    const { task, runs } = await waits(true)
    await runs()
    again.mockResolvedValueOnce(false)
    await tellOfComputers()
    expect(again).toHaveBeenCalledTimes(1)
    expect(await prisma.taskComment.count({ where: { taskId: task!.id } })).toBe(0)
  })

  it('is left alone while its run goes on, and once its task is done', async () => {
    const { task, runs } = await waits(true)
    await runs()
    await prisma.task.update({ where: { id: task!.id }, data: { runState: 'RUN_ACTIVE' } })
    await tellOfComputers()
    expect(again).not.toHaveBeenCalled()
    await prisma.task.update({ where: { id: task!.id }, data: { runState: 'RUN_NONE', doneAt: new Date() } })
    await tellOfComputers()
    expect(again).not.toHaveBeenCalled()
  })

  it.each([
    ['has no agent of the project\'s any more', { assignedAgentId: null }],
    ['waits for a person\'s answer, which starts its next run', { runState: 'RUN_BLOCKED' as const, runStateReason: WAITING_FOR_PERSON_REASON }],
  ])('says nothing and starts nothing on a task that %s', async (_, data) => {
    const { task, runs } = await waits(true)
    await prisma.task.update({ where: { id: task!.id }, data })
    await runs()
    await tellOfComputers()
    expect(again).not.toHaveBeenCalled()
    expect(await prisma.taskComment.count({ where: { taskId: task!.id } })).toBe(0)
  })

  it('in a conversation has its person told, until it uses the Computer', async () => {
    const { conversation, person, user, runs } = await waits(false)
    await runs()
    await tellOfComputers()
    expect(await told()).toMatchObject([{ userId: person.id, actionUrl: expect.stringContaining(conversation!.id) }])
    await usedNow((await computerOf(user, user.projectId))!, user)
    await tellOfComputers()
    expect(await told()).toEqual([])
  })

  it('in a conversation is told of for each person, whoever else there uses it, and once however many sessions waited', async () => {
    const { user, computer, conversation, runs } = await waits(false)
    const session = async (userId: string) => (await createSession({ userId, conversationId: conversation!.id, taskId: null })).id
    const other = await createUserWithRole('MEMBER')
    const theirs = { ...user, person: other.id, sessionId: await session(other.id) }
    const second = { ...user, sessionId: await session(user.person) }
    await joinComputer(computer, theirs)
    await joinComputer(computer, second)
    const running = await runs()
    await usedNow(running, theirs)
    await tellOfComputers()
    expect((await told()).map(n => n.userId)).toEqual([user.person])
    await usedNow(running, second)
    expect(await prisma.computerUse.count({ where: { waitedAt: { not: null } } })).toBe(0)
  })
})

describe('an agent whose Computer ended before it ran @SC-2686', () => {
  const site: SiteAsk = {
    online: () => true, start: async () => ({ started: false, why: 'none' }), list: async () => [], save: async () => ({ saved: true, branches: [] }), end: async () => {},
  }
  const pass = () => computersPass(site)
  const comments = (taskId: string) => prisma.taskComment.findMany({ where: { taskId } })
  const notices = (status = ['unread', 'read']) => prisma.notification.findMany({ where: { type: 'computer_wont_come', status: { in: status } } })
  const ends = (id: string, endedWhy: string, over: object = {}) => prisma.computer.update({ where: { id }, data: { state: 'ENDED', endedAt: new Date(), endedWhy, ...over } })

  it.each([
    ['Computers are turned off', async () => { await prisma.org.updateMany({ data: { computersOn: false } }) }, 'Computers were turned off in this organisation.'],
    ['someone leaves the line', async (id: string, by: string) => { await releaseComputer(id, 'released', by) }, 'left the line.'],
    ['no machine of its site can run one', async () => {}, "This project's site has no machine that can run Computers."],
    ['it was lost while it started', async (id: string) => { await ends(id, 'lost') }, 'It was lost while it was starting.'],
  ])('has its task and its person told why, once, when %s, and starts nothing', async (_, end, why) => {
    const { task, person, computer } = await waits(true)
    await end(computer.id, person.id)
    await pass()
    await pass()
    expect(await comments(task!.id)).toMatchObject([{ authorType: 'AGENT', content: expect.stringContaining(why) }])
    expect(await notices()).toMatchObject([{ userId: person.id, body: expect.stringContaining(why), actionUrl: expect.stringMatching(/^\/tasks\/.+-1$/) }])
    expect(again).not.toHaveBeenCalled()
  })

  it('is told of once its run has ended, and no longer once the task runs again', async () => {
    const { task, computer } = await waits(true)
    const state = (runState: 'RUN_ACTIVE' | 'RUN_NONE') => prisma.task.update({ where: { id: task!.id }, data: { runState } })
    await state('RUN_ACTIVE')
    await ends(computer.id, 'withdrawn')
    await tellOfComputers()
    expect(await notices()).toEqual([])
    await state('RUN_NONE')
    await tellOfComputers()
    expect(await notices()).toHaveLength(1)
    await state('RUN_ACTIVE')
    await tellOfComputers()
    await state('RUN_NONE')
    await tellOfComputers()
    expect([await notices(), await notices(['handled'])]).toEqual([[], [expect.anything()]])
    expect(await comments(task!.id)).toHaveLength(1)
  })

  it.each([
    ['its project was closed', 'projectClosed', {}, {}],
    ['its project is closed by now', 'withdrawn', { closedAt: new Date() }, {}],
    ['its task is done', 'withdrawn', {}, { doneAt: new Date() }],
    ['its task has another agent', 'withdrawn', {}, { assignedAgentId: null }],
    ['its task waits for a person\'s answer', 'withdrawn', {}, { runState: 'RUN_BLOCKED' as const, runStateReason: WAITING_FOR_PERSON_REASON }],
  ])('says nothing when %s', async (_, endedWhy, ofProject, ofTask) => {
    const { task, user, computer } = await waits(true)
    await prisma.project.update({ where: { id: user.projectId }, data: ofProject })
    await prisma.task.update({ where: { id: task!.id }, data: ofTask })
    await ends(computer.id, endedWhy)
    await tellOfComputers()
    expect([await comments(task!.id), await notices()]).toEqual([[], []])
  })

  it('says nothing where its work has joined another since', async () => {
    const { task, user, computer } = await waits(true)
    const { projectId, executionSiteId, askedForUserId } = computer
    await ends(computer.id, 'withdrawn')
    await joinComputer(await prisma.computer.create({ data: { projectId, executionSiteId, askedForUserId } }), user)
    await tellOfComputers()
    expect([await comments(task!.id), await notices()]).toEqual([[], []])
  })

  it('in a conversation has its person told once, however many sessions waited, until they have another', async () => {
    const { conversation, person, user, computer } = await waits(false)
    const second = await createSession({ userId: person.id, conversationId: conversation!.id, taskId: null })
    await joinComputer(computer, { ...user, sessionId: second.id })
    await ends(computer.id, 'withdrawn')
    await tellOfComputers()
    await tellOfComputers()
    expect(await notices()).toMatchObject([{ userId: person.id, body: expect.stringContaining('Left the line.'), actionUrl: expect.stringContaining(conversation!.id) }])
    const { projectId, executionSiteId, askedForUserId } = computer
    await joinComputer(await prisma.computer.create({ data: { projectId, executionSiteId, askedForUserId } }), user)
    await tellOfComputers()
    expect(await notices()).toEqual([])
  })

  it('is told of by the next pass when nobody could be told', async () => {
    const { person, computer } = await waits(false)
    await ends(computer.id, 'withdrawn')
    const fails = vi.spyOn(prisma.notification, 'create').mockRejectedValueOnce(new Error('no database'))
    await tellOfComputers().catch(() => {})
    fails.mockRestore()
    expect(await prisma.computerUse.count({ where: { waitedAt: { not: null } } })).toBe(1)
    await tellOfComputers()
    expect(await notices()).toMatchObject([{ userId: person.id }])
  })

  it('in a conversation is not told so of one that did run', async () => {
    const { computer, runs } = await waits(false)
    await runs()
    await tellOfComputers()
    await ends(computer.id, 'idle')
    await tellOfComputers()
    expect([await told(), await notices()]).toEqual([[], []])
  })
})
