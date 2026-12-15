/**
 * What someone who sees a project's tasks and not its work does read (access.md A3, A7, AS8, AS15): the plan whole, the
 * comments open to them and Activity without its reasons. `openAnswers` proves what is left out; this, what is there.
 */
import { describe, expect, it, vi } from 'vitest'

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
import * as site from '../../../test/fakes/siteRuntimeStore'
import { getBoardViews, getBoardView } from '../../../projects/boardViewOperations'
import { getAllBoards, getProjectByKey, getProjects, getTaskByKey, getTaskComments } from '../../../projects/queries'
import { getMyTasks } from '../../../projects/myTasksQueries'
import { ACTIVITY_PAGE, getTaskActivity } from '../../../projects/taskActivityQueries'
import { getTaskList } from '../../../projects/taskList/taskListQuery'
import { getRoadmap } from '../../../projects/planning/roadmapRead'
import { getRoadmapWork } from '../../../projects/planning/roadmapWork'
import { getTimelineRows } from '../../../projects/planning/timelineRows'
import { visiblePinnedItems } from '../../../pins/pinnedItems'
import { withStatedClientVersion } from '../../clientScope'
import { freshWorld, PLAN, type ProjectWorld } from './world'

// Every operation here reads the database through `prisma`, or through the entities Wasp hands it.
const as = (user: { id: string }) => ({ user, entities: { Project: prisma.project, Task: prisma.task, TaskComment: prisma.taskComment } }) as never
const refusal = (p: Promise<unknown> | unknown) => Promise.resolve(p).then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
const both = (w: ProjectWorld) => [w.people.viewer, w.people.planner]

describe('a Viewer and a Planner read the plan @AS3 @SC-2388 @SC-2389', () => {
  it('a task: its words, plan, agent and who it is for', async () => {
    const w = await freshWorld()
    for (const who of both(w)) {
      expect(await getTaskByKey({ taskKey: 'WORLD-1' }, as(who))).toMatchObject({
        title: PLAN, description: PLAN, state: 'TODO', priority: 'HIGH', labels: ['Tax'], planStart: new Date('2026-12-10'), planFinish: new Date('2026-12-20'),
        milestoneId: w.milestone.id, parent: null, runState: null, executionState: null, sprintId: w.sprint.id, onBehalfOfUserId: w.people.admin.id, assignedAgent: { name: 'Kernel' }, project: { seesWork: false },
      })
    }
    expect(await getTaskByKey({ taskKey: 'WORLD-1' }, as(w.people.admin))).toMatchObject({ runState: 'RUN_FAILED', project: { seesWork: true } })
  })

  it("an app on the client protocol is sent nothing it doesn't declare; hq's own pages are told whether to ask for the work @SC-2463", async () => {
    const w = await freshWorld()
    const read = () => getProjectByKey({ key: 'WORLD' }, as(w.people.viewer))
    expect(await read()).toHaveProperty('seesWork', false)
    expect(await withStatedClientVersion('2.0', read)).not.toHaveProperty('seesWork')
  })

  it("who made a task, a person or an agent, on hq's own page of it alone", async () => {
    const w = await freshWorld()
    const read = () => getTaskByKey({ taskKey: 'WORLD-1' }, as(w.people.viewer))
    await prisma.taskActivity.deleteMany({ where: { taskId: w.task.id, kind: 'CREATED' } })
    expect(await read()).toMatchObject({ createdBy: null })
    const made = await prisma.taskActivity.create({ data: { taskId: w.task.id, kind: 'CREATED', userId: w.member.id } })
    expect(await read()).toMatchObject({ createdBy: { userId: w.member.id, name: expect.any(String) } })
    await prisma.taskActivity.update({ where: { id: made.id }, data: { userId: null, agentId: w.agent.id } })
    expect(await read()).toMatchObject({ createdBy: { userId: null, name: 'Kernel' } })
    expect(await withStatedClientVersion('2.0', read)).not.toHaveProperty('createdBy')
  })

  it('the open comments, a reply only under an open topic; a member reads every one', async () => {
    const w = await freshWorld()
    for (const who of both(w)) expect((await getTaskComments({ taskId: w.task.id }, as(who))).map(c => c.content)).toEqual([PLAN, `${PLAN}: a reply`])
    expect(await getTaskComments({ taskId: w.task.id }, as(w.member))).toHaveLength(6)
  })

  it('Activity: what changed in the plan and that a run started or failed, without its reason, number or run', async () => {
    const w = await freshWorld()
    for (const who of both(w)) {
      const rows = await getTaskActivity({ taskId: w.task.id }, as(who))
      expect(Object.fromEntries(rows.map(r => [r.kind, r.detail]))).toEqual({
        CREATED: {}, EDITED: { fields: ['title'] }, MOVED: { fromColumnId: null, toColumnId: w.column.id }, ASSIGNED: { fromAgentId: null, toAgentId: w.agent.id },
        RUN_STARTED: {}, RUN_FAILED: {}, COMMENTED: { commentId: w.openComment.id, parentId: null },
      })
      expect(rows).toHaveLength(7)
    }
  })

  it('a page of Activity is full while there is more, however much of it is left out', async () => {
    const w = await freshWorld()
    await prisma.taskActivity.deleteMany({ where: { taskId: w.task.id } })
    const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, i))
    await prisma.taskActivity.createMany({ data: Array.from({ length: 2 * ACTIVITY_PAGE + 50 }, (_, i) => ({
      taskId: w.task.id, kind: 'EDITED' as const, userId: w.member.id, detail: { fields: [i % 2 ? 'title' : 'modelChoice'] }, createdAt: at(i),
    })) })
    const first = await getTaskActivity({ taskId: w.task.id }, as(w.people.viewer))
    expect(first).toHaveLength(ACTIVITY_PAGE)
    const rest = await getTaskActivity({ taskId: w.task.id, before: first.at(-1)!.createdAt.toISOString() }, as(w.people.viewer))
    expect(rest).toHaveLength(25)
  })

  it('the roadmap over dates has what is planned and the sprints, no start time and no work, and asks no site for runs', async () => {
    const w = await freshWorld()
    site.listRunsPage.mockClear()
    const read = async (who: { id: string }) => [await getRoadmap({ projectId: w.project.id, dates: true }, as(who)), await getTimelineRows({ none: true, projectId: w.project.id }, as(who)), await getRoadmapWork({ projectId: w.project.id }, as(who))] as const
    for (const who of both(w)) {
      const [, , work] = await read(who)
      expect([work.starts, work.runs]).toEqual([[], { slices: [], unavailable: null }])
    }
    expect(site.listRunsPage).not.toHaveBeenCalled()
    // Their plan is the same one a Member reads, but for what each may change.
    const plan = (answer: unknown) => JSON.stringify(answer, (key, value: unknown) => (key === 'mayPlan' || key === 'agents' ? undefined : value))
    const [roadmap, rows, work] = await read(w.people.admin)
    expect(work.starts.map(s => s.taskId)).toContain(w.task.id)
    for (const who of both(w)) { const theirs = await read(who); expect([plan(theirs[0]), plan(theirs[1])]).toEqual([plan(roadmap), plan(rows)]) }
  })

  it('every board but the execution one, which is as a board that is not there, listed, opened or pinned', async () => {
    const w = await freshWorld()
    const saved = await prisma.board.create({ data: { projectId: w.project.id, name: 'What agents do', view: 'EXECUTION' } })
    const execution = `${w.project.id}:execution`
    for (const who of both(w)) {
      expect((await getBoardViews({ projectId: w.project.id }, as(who))).map(b => b.name)).toEqual(['Task state', PLAN])
      expect((await getProjectByKey({ key: 'WORLD' }, as(who))).boards.map(b => b.name)).toEqual([PLAN])
      const missing = await refusal(getBoardView({ boardId: 'no-such-board' }, as(who)))
      for (const board of [{ boardId: saved.id }, { projectId: w.project.id, kind: 'EXECUTION' as const }]) expect(await refusal(getBoardView(board, as(who)))).toEqual(missing)
      await prisma.pin.createMany({ data: [execution, saved.id, `${w.project.id}:state`].map((itemId, position) => ({ userId: who.id, kind: 'BOARD' as const, itemId, position })) })
      expect((await visiblePinnedItems(who.id)).map(p => p.name)).toEqual(['Task state'])
    }
  })

  it('Your tasks has theirs in a project they only plan in, as the plan has it', async () => {
    const w = await freshWorld()
    await prisma.task.update({ where: { id: w.task.id }, data: { onBehalfOfUserId: w.people.planner.id } })
    expect(await getMyTasks(undefined, as(w.people.planner))).toMatchObject([{ title: PLAN, runState: null, executionState: null, result: null }])
  })
})

describe('someone its tasks are open to @AS15 @SC-2404', () => {
  it('reads them without being in it, is listed none of it among their own, and loses them when it is made narrower', async () => {
    const w = await freshWorld()
    const { outsider } = w.people
    await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'SPACE' } })
    expect(await getProjectByKey({ key: 'WORLD' }, as(outsider))).toMatchObject({ name: 'World', seesWork: false, executionSite: null })
    expect((await getTaskList({ projectId: w.project.id }, as(outsider))).rows).toHaveLength(3)
    expect((await getProjects(undefined, as(outsider)))).toMatchObject([{ isMember: false, myRole: null }])
    expect(await getAllBoards(undefined, as(outsider))).toEqual([])
    await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'PRIVATE' } })
    expect(await refusal(getTaskByKey({ taskKey: 'WORLD-1' }, as(outsider)))).toEqual(await refusal(getTaskByKey({ taskKey: 'WORLD-999' }, as(w.people.viewer))))
    expect(await refusal(getProjectByKey({ key: 'WORLD' }, as(outsider)))).toEqual(await refusal(getProjectByKey({ key: 'NONE' }, as(outsider))))
  })
})
