/**
 * Who a task is done on behalf of (adr-0089), against the real test DB: reading
 * it names the person and who queued it, and shows a project admin whom it may
 * be given to; giving it to someone is for whoever works in the project, only to a person
 * who does, and releases a block for lost access.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createUser } from '../../test/factories'
import { makeTask } from './projectsHarness'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { getTaskOnBehalfOf, setTaskOnBehalfOf } from '../onBehalfOfOperations'
import { LOST_ACCESS_REASON } from '../taskOnBehalfOf'

const person = (username: string) =>
  createUser({ auth: { create: { identities: { create: { providerName: 'username', providerUserId: username, providerData: '{}' } } } } })
const as = (user: { id: string } | null) => ({ user })

/** A private project administered by alice, with dana and erin as members, and outsider outside it. */
async function team() {
  const alice = await person('alice')
  const dana = await person('dana')
  const erin = await person('erin')
  const outsider = await person('outsider')
  const project = await createProject({ accessLevel: 'PRIVATE' })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: alice.id, role: 'ADMIN' },
    { projectId: project.id, userId: dana.id, role: 'MEMBER' },
    { projectId: project.id, userId: erin.id, role: 'MEMBER' },
  ] })
  return { alice, dana, erin, outsider, project }
}

describe('getTaskOnBehalfOf', () => {
  it('names the person and the agent and run that queued the task, and offers a member who may own it', async () => {
    const { dana, project } = await team()
    const agent = await createAgent({ name: 'Atlas', handle: 'atlas' })
    const task = await makeTask(project.id, { onBehalfOfUserId: dana.id, queuedByAgentId: agent.id, queuedBySessionId: 'sess-1' })

    expect(await getTaskOnBehalfOf({ taskId: task.id }, as(dana))).toEqual({
      onBehalfOf: { userId: dana.id, username: 'dana', hasAccess: true, mayWork: true },
      queuedBy: { kind: 'agent', agentId: agent.id, agentName: 'Atlas', agentHandle: 'atlas', sessionId: 'sess-1' },
      blockedForLostAccess: false,
      canReassign: true,
      candidates: ['alice', 'dana', 'erin'].map(username => expect.objectContaining({ username })),
    })
  })

  it('shows a project admin a removed person, the block, and who it may go to', async () => {
    const { alice, project } = await team()
    const task = await makeTask(project.id, { onBehalfOfUserId: 'gone', queuedByUserId: 'gone', runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON })

    const result = await getTaskOnBehalfOf({ taskId: task.id }, as(alice))

    expect(result?.onBehalfOf).toEqual({ userId: 'gone', username: 'Former member', hasAccess: false, mayWork: false })
    expect(result?.queuedBy).toEqual({ kind: 'person', person: { userId: 'gone', username: 'Former member' } })
    expect(result?.blockedForLostAccess).toBe(true)
    expect(result?.canReassign).toBe(true)
    expect(result?.candidates.map((c) => c.username)).toEqual(['alice', 'dana', 'erin'])
  })

  it('offers its admin nobody to choose in a closed project, where nothing changes @T5a @SC-2491', async () => {
    const { alice, dana, project } = await team()
    const task = await makeTask(project.id, { onBehalfOfUserId: dana.id })
    await prisma.project.update({ where: { id: project.id }, data: { closedAt: new Date() } })
    expect(await getTaskOnBehalfOf({ taskId: task.id }, as(alice))).toMatchObject({ canReassign: false, candidates: [] })
  })

  it('answers a caller outside the project as not found, and one not signed in with 401', async () => {
    const { dana, outsider, project } = await team()
    const task = await makeTask(project.id, { onBehalfOfUserId: dana.id })
    await expect(getTaskOnBehalfOf({ taskId: task.id }, as(outsider))).rejects.toMatchObject({ statusCode: 404 })
    await expect(getTaskOnBehalfOf({ taskId: task.id }, as(null))).rejects.toMatchObject({ statusCode: 401 })
  })
})

describe('setTaskOnBehalfOf @SC-475', () => {
  async function blockedTask() {
    const t = await team()
    const task = await makeTask(t.project.id, { onBehalfOfUserId: 'gone', runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON })
    return { ...t, task }
  }
  const fresh = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })

  it('any member gives the task another owner, which releases a loss-of-access block to idle and is a line in its Activity', async () => {
    const { dana, erin, task } = await blockedTask()

    await expect(setTaskOnBehalfOf({ taskId: task.id, userId: erin.id }, as(dana))).resolves.toEqual({ ok: true })

    expect(await fresh(task.id)).toMatchObject({ onBehalfOfUserId: erin.id, runState: 'RUN_NONE', runStateReason: null })
    expect(await prisma.taskActivity.findMany({ where: { taskId: task.id } })).toMatchObject([{ kind: 'OWNER_CHANGED', userId: dana.id, detail: { fromUserId: 'gone', toUserId: erin.id } }])
    expect(await prisma.taskComment.count()).toBe(0)
  })

  it('keeps it for the person it was for, once they can work there again: one press, refused until then', async () => {
    const { alice, dana, project } = await team()
    const task = await makeTask(project.id, { onBehalfOfUserId: dana.id, runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON })
    const role = (r: 'PLANNER' | 'MEMBER') => prisma.projectMember.update({ where: { projectId_userId: { projectId: project.id, userId: dana.id } }, data: { role: r } })
    const keep = (who: { id: string }) => setTaskOnBehalfOf({ taskId: task.id, userId: dana.id }, as(who))

    await role('PLANNER')
    expect((await getTaskOnBehalfOf({ taskId: task.id }, as(alice)))?.onBehalfOf).toMatchObject({ mayWork: false })
    await expect(keep(alice)).rejects.toMatchObject({ statusCode: 400 })
    expect((await fresh(task.id)).runStateReason).toBe(LOST_ACCESS_REASON)

    await role('MEMBER')
    expect(await getTaskOnBehalfOf({ taskId: task.id }, as(alice))).toMatchObject({ onBehalfOf: { mayWork: true }, blockedForLostAccess: true, canReassign: true })
    await keep(dana)
    expect(await fresh(task.id)).toMatchObject({ onBehalfOfUserId: dana.id, runState: 'RUN_NONE', runStateReason: null })
  })

  it('leaves any other run state alone when the task was not blocked for loss of access', async () => {
    const { alice, dana, erin, project } = await team()
    const task = await makeTask(project.id, { onBehalfOfUserId: dana.id, runState: 'RUN_BLOCKED', runStateReason: 'Awaiting tool approval' })
    await setTaskOnBehalfOf({ taskId: task.id, userId: erin.id }, as(alice))
    expect(await fresh(task.id)).toMatchObject({ onBehalfOfUserId: erin.id, runState: 'RUN_BLOCKED', runStateReason: 'Awaiting tool approval' })
  })

  it("refuses anyone who doesn't work in the project, a person who cannot reach the project, and a caller not signed in", async () => {
    const { alice, erin, outsider, project, task } = await blockedTask()
    const planner = await person('paula')
    await prisma.projectMember.create({ data: { projectId: project.id, userId: planner.id, role: 'PLANNER' } })
    for (const who of [planner, outsider]) await expect(setTaskOnBehalfOf({ taskId: task.id, userId: erin.id }, as(who))).rejects.toMatchObject({ statusCode: 403 })
    await expect(setTaskOnBehalfOf({ taskId: task.id, userId: outsider.id }, as(alice))).rejects.toMatchObject({ statusCode: 400 })
    await expect(setTaskOnBehalfOf({ taskId: task.id, userId: erin.id }, as(null))).rejects.toMatchObject({ statusCode: 401 })
    expect(await fresh(task.id)).toMatchObject({ onBehalfOfUserId: 'gone', runState: 'RUN_BLOCKED' })
    expect(await prisma.taskActivity.count()).toBe(0)
  })

  it('never undoes a change its page has not shown', async () => {
    const { alice, dana, erin, project } = await team()
    const task = await makeTask(project.id, { onBehalfOfUserId: dana.id })
    await setTaskOnBehalfOf({ taskId: task.id, userId: erin.id, seen: dana.id }, as(alice))
    await expect(setTaskOnBehalfOf({ taskId: task.id, userId: alice.id, seen: dana.id }, as(dana))).rejects.toMatchObject({ statusCode: 409 })
    // The same change sent again is done.
    await setTaskOnBehalfOf({ taskId: task.id, userId: erin.id, seen: dana.id }, as(alice))
    expect(await fresh(task.id)).toMatchObject({ onBehalfOfUserId: erin.id })
    expect(await prisma.taskActivity.count()).toBe(1)
  })
})
