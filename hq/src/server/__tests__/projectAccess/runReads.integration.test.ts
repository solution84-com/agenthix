/**
 * What a run is given of a task (access.md A11, A12), and what the live demo's visitors read and can't write (A6b, AS14).
 * Comments come with who wrote them and their role in the project; an epic and a milestone only where they are in the
 * task's own project.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'
import { taskCommentsForRun } from '../../../agents/taskCommentsForRun'
import { DEMO_REFUSAL, setDemoModeForTests } from '../../../demo/demoMode'
import { projectStanding } from '../../../projects/membership'
import { addTaskComment } from '../../../projects/actions'
import { getTaskByKey, getTaskComments } from '../../../projects/queries'
import { getMilestones } from '../../../projects/planOperations'
import { connectionCaller } from '../../../shared/testing/connectionCaller'
import { callOperation } from '../../controlplane/operations'
import { callerOf } from './callers'
import { freshWorld, SECRET, type ProjectWorld } from './world'

let w: ProjectWorld
const as = (user: { id: string }) => ({ user, entities: { Task: prisma.task, TaskComment: prisma.taskComment, Project: prisma.project } }) as never
beforeEach(async () => { w = await freshWorld() })
afterEach(() => setDemoModeForTests(null))

describe("a run reads comments as other people's words @A11", () => {
  it('each with its author and their role in the project as it is now', async () => {
    const named = async (displayName: string, role: 'ADMIN' | 'MEMBER' | 'PLANNER' | 'VIEWER' | null) => {
      const person = await createUserWithRole('MEMBER', { displayName })
      if (role) await joinProjectAs(w.project.id, person.id, role)
      await prisma.taskComment.create({ data: { taskId: w.idle.id, authorType: 'USER', userId: person.id, content: `From ${displayName}`, open: true } })
      return person
    }
    await named('Ada', 'ADMIN'); await named('Maya', 'MEMBER'); await named('Leader', 'PLANNER')
    const ana = await named('Ana', 'VIEWER')
    await named('Omar', null)
    const other = await prisma.agent.create({ data: { name: 'Other', handle: 'other' } as never })
    await prisma.taskComment.create({ data: { taskId: w.idle.id, authorType: 'AGENT', agentId: other.id, content: 'Noted' } })

    const given = await taskCommentsForRun(w.idle.id, w.agent.id)
    expect(given.map(c => `${c.author}: ${c.text}`)).toEqual([
      'Ada (Admin): From Ada', 'Maya (Member): From Maya', 'Leader (Planner): From Leader', 'Ana (Viewer): From Ana', 'Omar (not in this project): From Omar', '@other: Noted',
    ])
    await prisma.projectMember.updateMany({ where: { userId: ana.id }, data: { role: 'PLANNER' } })
    expect((await taskCommentsForRun(w.idle.id, w.agent.id)).map(c => c.author)).toContain('Ana (Planner)')
    const details = await callOperation('get_task_details', await callerOf('in the project', w.member.id, w), { taskId: 'WORLD-4' }) as { comments: Array<{ author: string }> }
    expect(details.comments.map(c => c.author)).toContain('Leader (Planner)')
  })
})

describe('a run stays in its project @A12', () => {
  it("a task's epic and milestone are given where they are in the same project, and not where they are in another", async () => {
    const elsewhere = await createProject({ accessLevel: 'PRIVATE', key: 'APART', name: 'Apart' })
    // Whoever the run is for being in the other project opens nothing.
    await joinProjectAs(elsewhere.id, w.member.id, 'MEMBER')
    const epic = await createTestTask({ data: { projectId: elsewhere.id, number: 1, title: SECRET, onBehalfOfUserId: w.member.id } as never })
    const milestone = await prisma.milestone.create({ data: { projectId: elsewhere.id, number: 2, name: SECRET, date: new Date('2027-02-02') } })
    const run = await callerOf('in the project', w.member.id, w)
    const details = async () => await callOperation('get_task_details', run, { taskId: 'WORLD-4' }) as { epic: unknown; milestone: unknown }

    await prisma.task.update({ where: { id: w.idle.id }, data: { parentId: w.other.id, milestoneId: w.milestone.id } })
    expect(await details()).toMatchObject({ epic: { taskId: w.other.id }, milestone: { milestoneId: w.milestone.id } })

    await prisma.task.update({ where: { id: w.idle.id }, data: { parentId: epic.id, milestoneId: milestone.id } })
    expect(await details()).toMatchObject({ epic: null, milestone: null })
    const said = JSON.stringify([
      await details(), await callOperation('list_tasks', run, { projectId: 'WORLD', state: 'TODO' }), await callOperation('get_board', run, { projectId: 'WORLD', kind: 'STATE' }),
    ])
    for (const value of [epic.id, milestone.id, '2027-02-02']) expect(said).not.toContain(value)
    // And from the other side: what is due for a milestone is what its own project has due.
    expect(JSON.stringify(await callOperation('list_milestones', connectionCaller({ userId: w.member.id, role: 'MEMBER' }), { projectId: 'APART' }))).not.toContain(w.idle.id)
    expect(JSON.stringify(await getMilestones({ projectId: elsewhere.id }, as(w.member)))).not.toContain(w.idle.id)
  })
})

describe("the live demo's visitors @AS14", () => {
  it("read the sample's work as before, and comment on nothing there", async () => {
    const visitor = w.people.viewer
    expect(await projectStanding(w.project.id, visitor.id)).toBe('none')
    setDemoModeForTests(true)
    expect(await projectStanding(w.project.id, visitor.id)).toBe('reads')
    expect(await getTaskByKey({ taskKey: 'WORLD-1' }, as(visitor))).toMatchObject({ runState: 'RUN_FAILED', runStateReason: `${SECRET}: why it failed`, project: { seesWork: true } })
    expect((await getTaskComments({ taskId: w.task.id }, as(visitor))).map(c => c.content)).toContain(`${SECRET}: an agent wrote it by itself`)

    const before = await prisma.taskComment.count()
    await expect(addTaskComment({ taskId: w.task.id, content: 'Hello' }, as(visitor))).rejects.toMatchObject({ statusCode: 403, message: DEMO_REFUSAL })
    await expect(addTaskComment({ taskId: w.task.id, content: 'Hello', parentId: w.openComment.id }, as(visitor))).rejects.toMatchObject({ statusCode: 403, message: DEMO_REFUSAL })
    for (const way of ['connection', 'own space', 'in the project'] as const) {
      await expect(callOperation('add_comment', await callerOf(way, visitor.id, w), { taskId: 'WORLD-1', content: 'Hello' })).rejects.toThrow()
    }
    expect(await prisma.taskComment.count()).toBe(before)
  })

  it('comment in their own space, which is theirs', async () => {
    setDemoModeForTests(true)
    const visitor = w.people.viewer
    const own = await createProject({ personalOwnerId: visitor.id, personalSpace: true, key: 'OWN' } as never)
    const task = await createTestTask({ data: { projectId: own.id, number: 1, title: 'Mine', onBehalfOfUserId: visitor.id } as never })
    await addTaskComment({ taskId: task.id, content: 'Hello' }, as(visitor))
    expect(await prisma.taskComment.count({ where: { taskId: task.id } })).toBe(1)
  })
})
