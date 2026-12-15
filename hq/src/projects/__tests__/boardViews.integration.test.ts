/**
 * What the deprecated board reads and the Timeline tool answer, against the real test DB. A task is on no board
 * (adr-0176): the mobile app's board reads answer from saved views, the project's Task state board named by the
 * project's own id, with their deprecated fields empty; and the timeline draws a lane per task type, with plans,
 * epics with their span, milestones and the slices of work the site's runs did, read in one round trip.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole, readerOf } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import type { TaskState } from '@prisma/client'
import { getProjectBoards } from '../boardOperations'
import { getAllBoards, getBoard, getBoards } from '../queries'
import { readTimeline } from '../timeline'
import { createTask } from '../taskService'
import { createTaskType } from '../taskTypeService'
import { saveBoard } from '../boardSaveService'
import { originByPerson } from '../taskOnBehalfOf'
import * as siteStore from '../../test/fakes/siteRuntimeStore'
import { ctx } from './projectsHarness'

async function world() {
  const person = await createUserWithRole('MEMBER')
  const project = await createProject({ accessLevel: 'OPEN' })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: person.id } })
  const bug = await createTaskType({ projectId: project.id, name: 'Bug' })
  const task = async (state: TaskState, data: Record<string, unknown> = {}, typeId?: string) => {
    const made = await createTask({ title: 'T', projectId: project.id, state, typeId, origin: originByPerson(person.id) })
    return Object.keys(data).length ? prisma.task.update({ where: { id: made.id }, data }) : made
  }
  return { person, project, bug, task }
}

describe('the deprecated board reads answer from saved views @SC-546', () => {
  it("lists the Task state board by the project's id, then the saved boards, each with its view and counts and no deprecated columns", async () => {
    const { person, project, bug, task } = await world()
    await task('TODO')
    await task('BACKLOG')
    await task('TODO', { executionState: 'NEEDS_YOU' }, bug.id)
    const bugs = await saveBoard({ projectId: project.id, name: 'Bugs', kind: 'TYPE', typeId: bug.id }, async () => true)

    const boards = await getProjectBoards({ projectId: project.id }, ctx(person))
    expect(boards.map(b => b.id)).toEqual([project.id, bugs.id])
    expect(boards[0]).toMatchObject({ kind: 'PROJECT_TASKS', name: 'Task state', needsYouCount: 1, view: { kind: 'STATE' } })
    expect(boards[0].viewColumns.map(c => [c.key, c.count])).toEqual([['BACKLOG', 1], ['TODO', 2], ['IN_PROGRESS', 0], ['DONE', 0]])
    expect(boards[1]).toMatchObject({ kind: 'WORKFLOW', archivedAt: null, view: { kind: 'TYPE', typeId: bug.id } })
    expect((await getBoards({ projectId: project.id }, ctx(person) as never)).map(b => [b.id, b.view.kind])).toEqual([[project.id, 'STATE'], [bugs.id, 'TYPE']])
    expect((await getAllBoards(undefined, ctx(person) as never)).filter(b => b.project.id === project.id).map(b => b.id)).toEqual([project.id, bugs.id])
  })

  it("opens the Task state board by the project's id, its tasks in the project's order", async () => {
    const { person, project, task } = await world()
    const first = await task('BACKLOG')
    const second = await task('TODO')
    const board = await getBoard({ boardId: project.id }, ctx(person) as never)
    expect(board).toMatchObject({ id: project.id, view: { kind: 'STATE' } })
    expect(board.tasks.map(t => t.id)).toEqual([first.id, second.id])
    expect(board.tasks[0]).toMatchObject({ state: 'BACKLOG', taskKey: `${project.key}-${first.number}` })
  })
})

describe('the timeline @SC-564', () => {
  const RANGE = { from: new Date('2026-10-01T00:00:00Z'), to: new Date('2026-11-01T00:00:00Z') }
  const NOW = new Date('2026-10-20T12:00:00Z')

  it('draws a lane per task type, the tasks with a plan, a start time or work in the range, never the Backlog; a task with subtasks here with their span; milestones', async () => {
    const { person, project, bug, task } = await world()
    const planned = await task('TODO', { planStart: new Date('2026-10-05'), planFinish: new Date('2026-10-07') }, bug.id)
    const scheduled = await task('TODO', { scheduleAt: new Date('2026-10-25T09:00:00Z'), scheduleNextDueAt: new Date('2026-10-25T09:00:00Z') }, bug.id)
    await task('TODO', { planStart: new Date('2026-12-01') }, bug.id)
    await task('BACKLOG', { planStart: new Date('2026-10-10') }, bug.id)
    const epicType = await prisma.taskType.findFirstOrThrow({ where: { projectId: project.id, kind: 'EPIC' } })
    const epic = await task('TODO', {}, epicType.id)
    await prisma.task.update({ where: { id: planned.id }, data: { parentId: epic.id } })
    const milestone = await prisma.milestone.create({ data: { number: 901, projectId: project.id, name: 'Live', date: new Date('2026-10-30') } })
    await prisma.task.update({ where: { id: epic.id }, data: { milestoneId: milestone.id } })

    const timeline = await readTimeline(project.id, RANGE, readerOf(person.id), NOW)
    expect(timeline.lanes.map(l => [l.name, l.backlogCount])).toEqual([['Epic', 0], ['Bug', 1]])
    expect(timeline.lanes.map(l => l.id)).toEqual([epicType.id, bug.id])
    expect(timeline.tasks.map(t => t.id).sort()).toEqual([planned.id, scheduled.id].sort())
    expect(timeline.tasks.find(t => t.id === planned.id)).toMatchObject({ laneId: bug.id, parent: { id: epic.id }, key: expect.stringMatching(/-\d+$/) })
    expect(timeline.parents).toEqual([expect.objectContaining({
      id: epic.id, laneId: epicType.id, milestoneId: milestone.id, taskIds: [planned.id],
      span: { start: new Date('2026-10-05T00:00:00Z'), finish: new Date('2026-10-07T00:00:00Z'), fromTasks: true },
    })])
    expect(timeline.milestones).toEqual([{ id: milestone.id, name: 'Live', date: new Date('2026-10-30T00:00:00Z'), taskIds: [epic.id] }])
  })

  it('draws a task with subtasks by what is under it, whatever its type, each in its own type’s lane', async () => {
    const { person, project, bug, task } = await world()
    const dates = { planStart: new Date('2026-10-05'), planFinish: new Date('2026-10-07') }
    const epicType = await prisma.taskType.findFirstOrThrow({ where: { projectId: project.id, kind: 'EPIC' } })
    const top = await task('TODO', {}, bug.id)
    const middle = await task('TODO', { parentId: top.id }, bug.id)
    const low = await task('TODO', { parentId: middle.id, ...dates }, bug.id)
    const alone = await task('TODO', dates, epicType.id)
    const timeline = await readTimeline(project.id, RANGE, readerOf(person.id), NOW)
    expect(timeline.parents.map(p => [p.id, p.parent?.id ?? null, p.taskIds])).toEqual([[middle.id, top.id, [low.id]]])
    expect(timeline.tasks.map(t => [t.id, t.laneId]).sort()).toEqual([[low.id, bug.id], [alone.id, epicType.id]].sort())
  })

  it('has a lane for a type that ever had a task here, one elsewhere in time or archived among them, and for an archived type only what is drawn of it', async () => {
    const { project, bug, task } = await world()
    const of = (kind: 'TASK' | 'EPIC') => prisma.taskType.findFirstOrThrow({ where: { projectId: project.id, kind } })
    const dates = { planStart: new Date('2026-10-05'), planFinish: new Date('2026-10-07') }
    await task('TODO', { planStart: new Date('2028-01-05'), planFinish: new Date('2028-01-07') }, (await of('EPIC')).id)
    await task('DONE', { archived: true }, (await of('TASK')).id)
    const bugTask = await task('DONE', dates, bug.id)
    await prisma.taskType.update({ where: { id: bug.id }, data: { archivedAt: new Date() } })
    const lanes = async () => (await readTimeline(project.id, RANGE, readerOf(), NOW)).lanes.map(l => l.name)
    expect(await lanes()).toEqual(['Task', 'Epic', 'Bug'])
    await prisma.task.update({ where: { id: bugTask.id }, data: { planStart: null, planFinish: null } })
    expect(await lanes()).toEqual(['Task', 'Epic'])
  })

  it('has the project\'s sprints once, over every lane', async () => {
    const { project } = await world()
    await prisma.sprint.create({ data: { projectId: project.id, number: 1, startDate: new Date('2026-10-05'), finishDate: new Date('2026-10-18') } })
    const timeline = await readTimeline(project.id, RANGE, readerOf(), NOW)
    expect(timeline.sprints.map(s => s.number)).toEqual([1])
  })

  it("reads the runs' slices from the site in one read, and says when the site could not be asked @SC-565", async () => {
    const { project, task } = await world()
    const worked = await task('DONE')
    const siteId = (await prisma.executionSite.findFirstOrThrow({ where: { id: project.executionSiteId! } })).siteId
    siteStore.addRun(siteId, { id: 'r1', taskId: worked.id, status: 'COMPLETED', startedAt: '2026-10-08T10:00:00.000Z', endedAt: '2026-10-08T11:00:00.000Z', createdAt: '2026-10-08T10:00:00.000Z' })
    siteStore.addRun(siteId, { id: 'r2', taskId: 'another-projects-task', status: 'COMPLETED', startedAt: '2026-10-09T10:00:00.000Z', endedAt: '2026-10-09T11:00:00.000Z', createdAt: '2026-10-09T10:00:00.000Z' })

    const timeline = await readTimeline(project.id, RANGE, readerOf(), NOW)
    expect(timeline.tasks.map(t => t.id)).toEqual([worked.id])
    expect(timeline.runs).toEqual({ slices: [expect.objectContaining({ runId: 'r1', taskId: worked.id })], unavailable: null, truncated: false })
    expect(siteStore.listRunsPage).toHaveBeenCalledTimes(1)

    siteStore.makeSiteUnreachable(siteId)
    const unreachable = await readTimeline(project.id, RANGE, readerOf(), NOW)
    expect(unreachable.runs.slices).toEqual([])
    expect(unreachable.runs.unavailable).toEqual(expect.any(String))
  })
})
