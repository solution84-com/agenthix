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
