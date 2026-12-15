/**
 * The task rules every task screen builds on (T0, T2, T9, T10), against the real test DB: an epic runs as any task does,
 * an agent may manage it; an archived task can be brought back by whoever may archive it; comments thread one level deep;
 * and what happens to a task is in its activity, with who did it.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createUserWithRole, createProject, joinProjectAs, epicTypeOf } from '../../test/factories'
import { ctx, columnOfState, makeBoard, makeTask, assignAgent } from './projectsHarness'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { addTaskComment, archiveTask, createTask, moveTaskToColumn, runTask, unarchiveTask, updateTask } from '../actions'
import { getTaskActivity } from '../taskActivityQueries'
import { getTaskComments } from '../queries'
import { claimTask } from '../../agents/taskSlotClaim'
import { startAgent } from '../agentStart'
import { moveTask } from '../taskTypeOperations'
import * as taskRunnerFake from '../../test/fakes/TaskRunner'

async function cast(taskData: Record<string, unknown> = {}) {
  const person = await createUserWithRole('MEMBER')
  const project = await createProject({ accessLevel: 'OPEN' })
  await joinProjectAs(project.id, person.id, 'MEMBER')
  const agent = await createAgent()
  await assignAgent(project.id, agent.id)
  const task = await makeTask(project.id, { state: 'TODO', onBehalfOfUserId: person.id, ...taskData })
  return { person, project, agent, task }
}

const activityOf = (taskId: string) => prisma.taskActivity.findMany({ where: { taskId }, orderBy: { createdAt: 'asc' } })

describe('a type decides nothing of what may be done (RM15, adr-0233)', () => {
  it('runs an epic when a person presses Run, and claims it as any task', async () => {
    const c = await cast({ epic: true, assignedAgentId: null })
    await updateTask({ taskId: c.task.id, assignedAgentId: c.agent.id }, ctx(c.person))
    await runTask({ taskId: c.task.id }, ctx(c.person))
    expect(taskRunnerFake.startedTasks).toHaveLength(1)
    expect(await claimTask(c.task.id, c.agent.id, c.project.id, 'person', c.person.id)).toBe('claimed')
  })

  it("puts one in its agent's line by Start", async () => {
    const c = await cast({ epic: true, runState: 'RUN_NONE', state: 'TODO' })
    await prisma.task.update({ where: { id: c.task.id }, data: { assignedAgentId: c.agent.id } })
    expect((await startAgent(c.project.id, c.agent.id, [c.task.id], c.person.id)).started).toBe(1)
  })

  it('changes to any type while its run waits or goes, and leaves the run as it is', async () => {
    for (const runState of ['RUN_QUEUED', 'RUN_ACTIVE'] as const) {
      const c = await cast({ runState })
      const epicType = await epicTypeOf(c.project.id)
      await moveTask({ taskId: c.task.id, typeId: epicType }, ctx(c.person))
      expect(await prisma.task.findUniqueOrThrow({ where: { id: c.task.id }, include: { type: true } })).toMatchObject({ runState, type: { kind: 'EPIC' } })
    }
  })
})

describe('unarchiving a task (T9)', () => {
  it('brings an archived task back, and records both', async () => {
    const c = await cast()
    await archiveTask({ taskId: c.task.id }, ctx(c.person))
    const back = await unarchiveTask({ taskId: c.task.id }, ctx(c.person))
    expect(back.archived).toBe(false)
    expect((await activityOf(c.task.id)).map(a => [a.kind, a.userId])).toEqual([['ARCHIVED', c.person.id], ['UNARCHIVED', c.person.id]])
  })

  it('is refused to someone not in the project, and changes nothing', async () => {
    const c = await cast({ archived: true })
    const outsider = await createUserWithRole('MEMBER')
    const project = await createProject({ accessLevel: 'PRIVATE' })
    await prisma.task.update({ where: { id: c.task.id }, data: { projectId: project.id } })
    await expect(unarchiveTask({ taskId: c.task.id }, ctx(outsider))).rejects.toMatchObject({ statusCode: 404 })
    expect((await prisma.task.findUniqueOrThrow({ where: { id: c.task.id } })).archived).toBe(true)
  })
})

describe('comments thread one level deep (T0)', () => {
  it('takes a reply to a top-level comment, and refuses a reply to a reply or to another task', async () => {
    const c = await cast()
    const other = await cast()
    const top = await addTaskComment({ taskId: c.task.id, content: 'Should this cover the footer too?' }, ctx(c.person))
    const reply = await addTaskComment({ taskId: c.task.id, content: 'Yes', parentId: top.id }, ctx(c.person))
    expect(reply.parentId).toBe(top.id)
    await expect(addTaskComment({ taskId: c.task.id, content: 'And?', parentId: reply.id }, ctx(c.person))).rejects.toMatchObject({ statusCode: 400 })
    await expect(addTaskComment({ taskId: other.task.id, content: 'Here?', parentId: top.id }, ctx(other.person))).rejects.toMatchObject({ statusCode: 404 })
    expect(await prisma.taskComment.count()).toBe(2)
  })
})

describe('a comment saved from the conversation before 2.0 of the client protocol (T0)', () => {
  it('is read back as saved; a comment posted now is written in the comments and open, and one sent as saved is refused', async () => {
    const c = await cast()
    const saved = await prisma.taskComment.create({ data: { taskId: c.task.id, authorType: 'USER', userId: c.person.id, content: 'Keep the tone', savedFromConversation: true } })
    await expect(addTaskComment({ taskId: c.task.id, content: 'Saved by itself', savedFromConversation: true } as { taskId: string; content: string }, ctx(c.person))).rejects.toMatchObject({ statusCode: 409 })
    const written = await addTaskComment({ taskId: c.task.id, content: 'Typed here' }, ctx(c.person))
    expect(written.savedFromConversation).toBe(false)
    const read = await getTaskComments({ taskId: c.task.id }, ctx(c.person))
    expect(read.map(r => [r.id, r.savedFromConversation])).toEqual([[saved.id, true], [written.id, false]])
    const rows = await prisma.taskComment.findMany({ where: { taskId: c.task.id }, orderBy: { createdAt: 'asc' } })
    expect(rows.map(r => r.savedFromConversation)).toEqual([true, false])
    // What a Viewer may read: what a person writes, never what came out of a conversation.
    const open = new Map((await prisma.taskComment.findMany({ select: { id: true, open: true } })).map(r => [r.id, r.open]))
    expect(open.get(saved.id)).toBe(false)
    expect([...open.values()].filter(Boolean)).toHaveLength(1)
  })
})

describe("a task's activity (T0)", () => {
  it('records its creation, an edit with the fields it changed, an assignment, a move and a comment, by whom', async () => {
    const c = await cast()
    const created = await createTask({ projectId: c.project.id, title: 'Check the footer links' }, ctx(c.person))
    await updateTask({ taskId: created.id, title: 'Check every footer link', description: 'All pages' }, ctx(c.person))
    await updateTask({ taskId: created.id, assignedAgentId: c.agent.id }, ctx(c.person))
    await moveTaskToColumn({ taskId: created.id, columnId: await columnOfState(c.project.id, 'DONE') }, ctx(c.person))
    await addTaskComment({ taskId: created.id, content: 'Looks good' }, ctx(c.person))

    const rows = await activityOf(created.id)
    expect(rows.map(r => r.kind)).toEqual(['CREATED', 'EDITED', 'ASSIGNED', 'MOVED', 'COMMENTED'])
    expect(rows.every(r => r.userId === c.person.id && r.agentId === null)).toBe(true)
    expect(rows[1].detail).toEqual({ fields: ['title', 'description'] })
    expect(rows[2].detail).toEqual({ fromAgentId: null, toAgentId: c.agent.id })
    const done = await prisma.task.findUniqueOrThrow({ where: { id: created.id }, select: { columnId: true } })
    expect(rows[3].detail).toMatchObject({ toColumnId: done.columnId })
  })

  it('records nothing for an edit that changed nothing', async () => {
    const c = await cast()
    await updateTask({ taskId: c.task.id, title: c.task.title }, ctx(c.person))
    expect(await activityOf(c.task.id)).toEqual([])
  })

  it('is read newest first, with who did it by name, by whoever may see the task', async () => {
    const c = await cast()
    await archiveTask({ taskId: c.task.id }, ctx(c.person))
    await prisma.taskActivity.create({ data: { taskId: c.task.id, kind: 'RUN_FINISHED', agentId: c.agent.id, runId: 'run-x', detail: { number: 1 } } })
    const rows = await getTaskActivity({ taskId: c.task.id }, ctx(c.person))
    expect(rows.map(r => [r.kind, r.by, r.name])).toEqual([['RUN_FINISHED', 'agent', c.agent.name], ['ARCHIVED', 'person', 'You']])
  })
})
