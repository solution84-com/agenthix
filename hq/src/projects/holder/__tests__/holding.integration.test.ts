/**
 * A task's agent (Home and Questions spec, O2 to O6, O13), against the real test database: one of the project's or a connected one,
 * chosen by any member, refused over a change they haven't seen, and gone when it can do no more; and who worked on it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { createAgent, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'
import { assignAgent, makeTask } from '../../__tests__/projectsHarness'
import type { CallerContext } from '../../../server/controlplane/types'
import type { ConnectionGroup } from '../../../shared/connections'
import { changeTasksOp, createTaskOp, getTaskDetailsOp, listTasksOp, updateTaskOp } from '../../../server/controlplane/taskOps'
import { CONNECTED_AGENT_HAS_IT, setTaskSchedule } from '../../../automation/taskSchedule'
import { runTask, updateTask } from '../../actions'
import { CHANGED_MEANWHILE, releaseConnection, releaseConnectionsOf } from '../assign'
import { getTaskWorkedOnBy } from '../workedOnBy'

const as = (id: string) => ({ user: { id }, entities: { Task: prisma.task, Agent: prisma.agent } }) as never
const code = (p: Promise<unknown>) => p.then(() => 'done', (e: { code?: string; statusCode?: number }) => e.code ?? e.statusCode)
const DAY = 24 * 3_600_000

async function world() {
  const [avery, blake, viewer, stranger] = (await Promise.all([1, 2, 3, 4].map(() => createUserWithRole('MEMBER')))).map(u => u!.id) as [string, string, string, string]
  const project = (await createProject({ accessLevel: 'PRIVATE' })).id
  await joinProjectAs(project, avery, 'MEMBER')
  await joinProjectAs(project, blake, 'MEMBER')
  await joinProjectAs(project, viewer, 'VIEWER')
  const writer = await createAgent(), checker = await createAgent()
  for (const a of [writer, checker]) await assignAgent(project, a.id)
  await prisma.personConnection.create({ data: { id: 'c1', userId: avery, name: 'Claude Code', tokenHash: 'hash-c1', tokenPrefix: 'ahx_', canChangeTasks: true, expiresAt: new Date(Date.now() + 86_400_000) } })
  return { avery, blake, viewer, stranger, project, writer, checker }
}
type World = Awaited<ReturnType<typeof world>>

const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })
const assignments = (taskId: string) => prisma.taskActivity.findMany({ where: { taskId, kind: 'ASSIGNED' }, orderBy: { createdAt: 'asc' } })
/** Avery's Claude Code, as a task's agent. */
const CLAUDE = { assignedConnectionId: 'c1', assignedViaConnection: 'Claude Code' }
const through = (userId: string): CallerContext => ({
  kind: 'connection',
  connection: { connectionId: 'c1', name: 'Claude Code', userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['read', 'change_tasks']), projectIds: null },
})
const runOf = (w: World, taskId: string): CallerContext => ({
  kind: 'run', claims: { agentId: w.writer.id, sessionId: 's1', taskId, projectId: w.project },
} as unknown as CallerContext)

let w: World
beforeEach(async () => { w = await world() })
const task = (over: Record<string, unknown> = {}) => makeTask(w.project, { onBehalfOfUserId: w.avery, ...over })
const connected = (over: Record<string, unknown> = {}) => task({ assignedUserId: w.avery, ...CLAUDE, ...over })

describe('choosing the agent @SC-2662', () => {
  it('is any member’s, leaves the owner, starts nothing, and is a line in Activity', async () => {
    const t = await task()
    await updateTask({ taskId: t.id, assignedAgentId: w.writer.id }, as(w.blake))
    expect(await row(t.id)).toMatchObject({ assignedAgentId: w.writer.id, onBehalfOfUserId: w.avery, runState: 'RUN_NONE' })
    await updateTask({ taskId: t.id, assignedAgentId: null }, as(w.avery))
    expect(await row(t.id)).toMatchObject({ assignedAgentId: null })
    expect(await assignments(t.id)).toMatchObject([{ userId: w.blake, detail: { fromAgentId: null, toAgentId: w.writer.id } }, { userId: w.avery, detail: { fromAgentId: w.writer.id, toAgentId: null } }])
    for (const who of [w.viewer, w.stranger]) expect(await code(updateTask({ taskId: t.id, assignedAgentId: w.writer.id }, as(who)))).not.toBe('done')
  })

  it('is refused over a change they haven’t seen, and the same change sent again is done', async () => {
    const t = await task({ assignedAgentId: w.writer.id }), seen = `agent:${w.writer.id}`
    await updateTask({ taskId: t.id, assignedAgentId: w.checker.id, agentSeen: seen }, as(w.blake))
    await expect(updateTask({ taskId: t.id, assignedAgentId: null, agentSeen: seen }, as(w.avery))).rejects.toMatchObject({ statusCode: 409, message: CHANGED_MEANWHILE })
    expect(await code(updateTask({ taskId: t.id, assignedAgentId: w.checker.id, agentSeen: seen }, as(w.blake)))).toBe('done')
    expect(await row(t.id)).toMatchObject({ assignedAgentId: w.checker.id })
    expect(await assignments(t.id)).toHaveLength(1)
  })

  it('takes a connected agent off by what the page showed', async () => {
    const t = await connected()
    await updateTask({ taskId: t.id, assignedAgentId: null, agentSeen: `connection:${w.avery}:Claude Code` }, as(w.blake))
    expect(await row(t.id)).toMatchObject({ assignedUserId: null, assignedConnectionId: null, assignedViaConnection: null })
  })

  it('never leaves a person without a connection, in the database itself', async () => {
    const t = await task()
    await expect(prisma.task.update({ where: { id: t.id }, data: { assignedUserId: w.blake } })).rejects.toThrow()
  })
})

describe('an agent outside Agenthix @SC-2662', () => {
  it('puts itself on a task, and has no more of it once its connection is revoked', async () => {
    const t = await task()
    await updateTaskOp(through(w.avery), { taskId: t.id, assignedAgentId: 'me' })
    expect(await row(t.id)).toMatchObject({ assignedUserId: w.avery, ...CLAUDE, assignedAgentId: null })
    expect(await getTaskDetailsOp(through(w.avery), { taskId: t.id })).toMatchObject({ owner: { id: w.avery }, assignedAgentId: null, connectedAgent: { name: 'Claude Code', for: { id: w.avery } } })
    expect((await listTasksOp(through(w.avery), { projectId: w.project, assignedAgentId: 'me' })).tasks.map(x => x.taskId)).toEqual([t.id])

    await releaseConnection('c1')
    expect(await row(t.id)).toMatchObject({ assignedUserId: null, assignedConnectionId: null, onBehalfOfUserId: w.avery })
    expect((await assignments(t.id)).at(-1)).toMatchObject({ userId: null, agentId: null, detail: { fromUserId: w.avery, fromVia: 'Claude Code' } })
  })

  it('puts itself on several, and on one it makes', async () => {
    const [a, b] = [await task(), await task()]
    await changeTasksOp(through(w.avery), { taskIds: [a.id, b.id], assignedAgentId: 'me' })
    for (const t of [a, b]) expect(await row(t.id)).toMatchObject(CLAUDE)
    const made = await createTaskOp(through(w.avery), { projectId: w.project, title: 'New', assignedAgentId: 'me' })
    expect(await row(made.taskId)).toMatchObject(CLAUDE)
  })

  it('takes none from an agent at work, and withdraws a start that waits', async () => {
    const working = await task({ assignedAgentId: w.writer.id, state: 'IN_PROGRESS', runState: 'RUN_ACTIVE', runId: 'r1' }), waiting = await task({ assignedAgentId: w.writer.id, runState: 'RUN_QUEUED' })
    expect(await code(updateTaskOp(through(w.avery), { taskId: working.id, assignedAgentId: 'me' }))).not.toBe('done')
    expect(await row(working.id)).toMatchObject({ assignedAgentId: w.writer.id, runState: 'RUN_ACTIVE' })
    await updateTaskOp(through(w.avery), { taskId: waiting.id, assignedAgentId: 'me' })
    expect(await row(waiting.id)).toMatchObject({ ...CLAUDE, runState: 'RUN_NONE' })
  })

  it('has a task that nothing here runs, now or at a time', async () => {
    const at = new Date(Date.now() + DAY).toISOString(), t = await connected(), agents = await task({ assignedAgentId: w.writer.id })
    expect(await code(Promise.resolve(runTask({ taskId: t.id }, as(w.avery))))).toBe(400)
    await expect(setTaskSchedule(t.id, { at }, { kind: 'person', userId: w.avery })).rejects.toThrow(CONNECTED_AGENT_HAS_IT)
    expect(await row(t.id)).toMatchObject({ scheduleAt: null, runState: 'RUN_NONE' })
    await setTaskSchedule(agents.id, { at }, { kind: 'person', userId: w.avery })
    expect((await row(agents.id)).scheduleAt).not.toBeNull()
  })

  it('loses the open tasks of someone who leaves, and keeps what it finished', async () => {
    const open = await connected(), done = await connected({ state: 'DONE' })
    await releaseConnectionsOf(w.project, w.avery)
    expect(await row(open.id)).toMatchObject({ assignedUserId: null, assignedConnectionId: null })
    expect(await row(done.id)).toMatchObject(CLAUDE)
  })
})

describe('a tool @SC-2662', () => {
  it('means the agent that calls by "me", and never gives a task to a person', async () => {
    const run = await task({ assignedAgentId: w.writer.id, state: 'IN_PROGRESS', runState: 'RUN_ACTIVE', runId: 'r1' }), other = await task()
    await updateTaskOp(runOf(w, run.id), { taskId: other.id, assignedAgentId: 'me' })
    expect(await row(other.id)).toMatchObject({ assignedAgentId: w.writer.id })
    await expect(updateTaskOp(through(w.avery), { taskId: other.id, assignedAgentId: w.blake })).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('never a person') })
    expect(await row(other.id)).toMatchObject({ assignedAgentId: w.writer.id })
  })
})

describe('who worked on it @SC-2662', () => {
  it('names whoever changed it, once each, never who only owns it or was chosen, and nobody to who doesn’t see the work', async () => {
    const t = await task({ assignedAgentId: w.writer.id })
    await updateTask({ taskId: t.id, assignedAgentId: w.checker.id }, as(w.blake))
    expect(await getTaskWorkedOnBy({ taskId: t.id }, as(w.avery))).toEqual([])
    await updateTask({ taskId: t.id, title: 'Better words' }, as(w.blake))
    await updateTask({ taskId: t.id, title: 'Better words still' }, as(w.blake))
    await updateTaskOp(through(w.avery), { taskId: t.id, priority: 'high' })
    const names = await getTaskWorkedOnBy({ taskId: t.id }, as(w.blake))
    expect(names).toHaveLength(2)
    expect(names[1]).toMatch(/^Claude Code, for /)
    expect(await getTaskWorkedOnBy({ taskId: t.id }, as(w.viewer))).toEqual([])
    expect(await code(getTaskWorkedOnBy({ taskId: t.id }, as(w.stranger)))).toBe(404)
  })
})
