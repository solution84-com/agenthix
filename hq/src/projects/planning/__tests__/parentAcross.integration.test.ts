/**
 * A parent or a subtask in a project the reader can't open, in everything that reads a task (access.md A14): a parent by
 * its name and date, a subtask as a number, and neither by its key, its id or its project.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createProject, createTestTask, createUserWithRole, joinProjectAs, taskTypeOf } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => ({ triggerSnapshotPush: vi.fn() }))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import type { CallerContext } from '../../../server/controlplane/types'
import { getBoardOp, listBoardsOp } from '../../../server/controlplane/boardOps'
import { createTaskOp, getTaskDetailsOp, listTasksOp, updateTaskOp } from '../../../server/controlplane/taskOps'
import { toolParent } from '../../../server/controlplane/taskToolShapes'
import { createTask, updateTask } from '../../actions'
import { getBoardChoices, getBoardView, getBoardViews, getBoardViewsAcrossProjects } from '../../boardViewOperations'
import { getMyTasks } from '../../myTasksQueries'
import { updateTaskPlan } from '../../planOperations'
import { getAllTasks, getBoard, getProject, getProjectByKey, getTask, getTaskByKey, getTasks } from '../../queries'
import { getProjectSprints, getProjectSprintTasks, getSprintPlanning } from '../../sprintOperations'
import { getMyTaskList, getTaskList } from '../../taskList/taskListQuery'
import { getTaskTypes } from '../../taskTypeOperations'
import { getRoadmap } from '../roadmapRead'
import { getTimelineRows } from '../timelineRows'

const DAY = new Date('2027-03-19')
let w: Awaited<ReturnType<typeof world>>
beforeEach(async () => { w = await world() })

/** SHOP, which the person works in, and GROW, which they can't see: a task of each is under one of the other. */
async function world() {
  const [owner, person] = [await createUserWithRole('MEMBER'), await createUserWithRole('MEMBER')]
  const [grow, shop] = [await createProject({ accessLevel: 'PRIVATE', key: 'GROW', name: 'Grow online sales' }), await createProject({ accessLevel: 'PRIVATE', key: 'SHOP' })]
  for (const p of [grow, shop]) await joinProjectAs(p.id, owner.id, 'ADMIN')
  await joinProjectAs(shop.id, person.id, 'MEMBER')
  const [growType, shopType] = [await taskTypeOf(grow.id), await taskTypeOf(shop.id)]
  const todo = async (typeId: string) => (await prisma.typeColumn.findFirstOrThrow({ where: { typeId, state: 'TODO' } })).id
  const base = { state: 'TODO', onBehalfOfUserId: person.id }
  const parent = await createTestTask({ data: { ...base, projectId: grow.id, number: 12, title: 'Pay in three', description: 'Secret terms', planFinish: DAY, typeId: growType, columnId: await todo(growType) } })
  const sprint = await prisma.sprint.create({ data: { projectId: shop.id, number: 1, startDate: new Date(), finishDate: new Date(Date.now() + 864e5) } })
  const inShop = { ...base, projectId: shop.id, typeId: shopType, columnId: await todo(shopType) }
  const task = await createTestTask({ data: { ...inShop, number: 1, title: 'Instalments', parentId: parent.id, planStart: DAY, planFinish: DAY, sprintId: sprint.id } })
  const loose = await createTestTask({ data: { ...inShop, number: 2, title: 'Show the dates', parentId: parent.id } })
  const open = await createTestTask({ data: { ...inShop, number: 3, title: 'Checkout', planStart: DAY, planFinish: DAY } })
  const hidden = await createTestTask({ data: { ...base, projectId: grow.id, number: 13, title: 'Secret supplier', parentId: open.id, planStart: new Date('2031-01-01'), planFinish: new Date('2031-01-02') } })
  return { owner, person, grow, shop, parent, task, loose, open, hidden, sprint }
}

const as = (user: { id: string }) => ({ user, entities: prisma && { Project: prisma.project, Task: prisma.task, TaskComment: prisma.taskComment } }) as never
const connection = (userId: string, projectIds: string[] | null = null) =>
  ({ kind: 'connection', connection: { connectionId: 'c', userId, role: 'MEMBER', groups: new Set(), projectIds } }) as unknown as CallerContext

/** Everything that answers with a task, a list of them or a count of them. */
const READS: Record<string, (c: never) => unknown> = {
  getTask: c => getTask({ taskId: w.task.id }, c),
  getTaskByKey: c => getTaskByKey({ taskKey: 'SHOP-1' }, c),
  getTasks: c => getTasks({ projectId: w.shop.id }, c),
  getMyTasks: c => getMyTasks(undefined, c),
  getAllTasks: c => getAllTasks({}, c),
  getProject: c => getProject({ projectId: w.shop.id }, c),
  getProjectByKey: c => getProjectByKey({ key: 'SHOP' }, c),
  getTaskList: c => getTaskList({ projectId: w.shop.id }, c),
  getMyTaskList: c => getMyTaskList({}, c),
  getBoard: c => getBoard({ boardId: w.shop.id }, c),
  getBoardView: c => getBoardView({ projectId: w.shop.id, kind: 'STATE' }, c),
  getProjectSprintTasks: c => getProjectSprintTasks({ sprintId: w.sprint.id }, c),
  getProjectSprints: c => getProjectSprints({ projectId: w.shop.id }, c),
  getSprintPlanning: c => getSprintPlanning({ projectId: w.shop.id }, c),
  updateTask: c => updateTask({ taskId: w.task.id, title: 'Instalments' }, c),
  updateTaskPlan: c => updateTaskPlan({ taskId: w.task.id, planFinish: '2027-03-19' }, c),
  list_tasks: () => listTasksOp(connection(w.person.id), { projectId: w.shop.id }),
  get_task_details: () => getTaskDetailsOp(connection(w.person.id), { taskId: w.task.id }),
  get_board: () => getBoardOp(connection(w.person.id), { projectId: w.shop.id, kind: 'STATE' }),
  update_task: () => updateTaskOp(connection(w.person.id), { taskId: w.task.id, priority: 'high' }),
}
/** These answer across projects, so they name one the person can see besides. */
const giveAway = () => [w.parent.id, w.hidden.id, w.grow.id, 'GROW', 'Grow online sales', 'Secret']

describe('a parent in a project the reader can’t open @AS7 @SC-2414', () => {
  // Their own tasks are those whose For is them, in projects they see.
  it.each(Object.keys(READS))('%s: its name, and no key, id or project', async (name) => {
    const said = JSON.stringify(await READS[name]!(as(w.person)))
    expect(said).toContain('Pay in three')
    for (const secret of giveAway()) expect(said, secret).not.toContain(secret)
    // With a role there, the same read says where it is.
    await joinProjectAs(w.grow.id, w.person.id, 'VIEWER')
    expect(JSON.stringify(await READS[name]!(as(w.person)))).toContain('GROW-12')
  })

  it('what a filter offers names only those they can open', async () => {
    expect((await getBoardChoices({ projectId: w.shop.id }, as(w.person))).parents).toEqual([])
    expect((await getTaskList({ projectId: w.shop.id }, as(w.person))).options.parents).toEqual([])
    await joinProjectAs(w.grow.id, w.person.id, 'VIEWER')
    expect((await getBoardChoices({ projectId: w.shop.id }, as(w.person))).parents).toEqual([{ id: w.parent.id, key: 'GROW-12', name: 'Pay in three' }])
    expect(await getTaskTypes({ projectId: w.shop.id }, as(w.person))).not.toHaveLength(0)
  })
})

describe('a subtask in a project the reader can’t open @AS7 @SC-2415', () => {
  it('is a number in a list, on a board and on the timeline', async () => {
    const list = await getTaskList({ projectId: w.shop.id }, as(w.person))
    expect(JSON.stringify(list)).not.toMatch(/Secret/)
    const timeline = JSON.stringify([await getRoadmap({ projectId: w.shop.id, dates: true }, as(w.person)), await getTimelineRows({ none: true, projectId: w.shop.id }, as(w.person)), await getTimelineRows({ taskId: w.open.id }, as(w.person))])
    expect(timeline).toContain('Checkout')
    expect(timeline).not.toContain(w.hidden.id)
    expect(timeline).not.toContain('2031')
  })
})

describe('a tool, for a caller that reaches less than its person @SC-2401', () => {
  const parent = { name: 'Pay in three', date: DAY, id: 'p', key: 'GROW-12' }
  const run = (projectId: string | null) => ({ kind: 'run', claims: { projectId, taskId: null } }) as unknown as CallerContext
  const turn = { kind: 'turn', turn: { home: 'PERSON', projectId: null, taskId: null } } as unknown as CallerContext
  it('a run in a project is told only that the parent is elsewhere; others never its key where they may not go (A12)', () => {
    const named = { title: 'Pay in three', due: '2027-03-19' }
    expect(toolParent(parent, 'GROW-13', run('grow'))).toStrictEqual({ key: 'GROW-12', ...named })
    expect(toolParent(parent, 'SHOP-1', run('shop'))).toStrictEqual({ inAnotherProject: true })
    expect(toolParent({ name: 'Pay in three', date: DAY }, 'SHOP-1', run('shop'))).toStrictEqual({ inAnotherProject: true })
    expect(toolParent(parent, 'SHOP-1', run(null))).toStrictEqual({ key: 'GROW-12', ...named })
    expect(toolParent(parent, 'SHOP-1', turn)).toStrictEqual(named)
    expect(toolParent(parent, 'SHOP-1', connection('u', ['shop']))).toStrictEqual(named)
    expect(toolParent(parent, 'SHOP-1', connection('u'))).toStrictEqual({ key: 'GROW-12', ...named })
    expect(toolParent(null, 'SHOP-1', run('shop'))).toBeNull()
  })

  it('names a parent by its key, and one it can’t reach is refused as a key that names nothing @AS8', async () => {
    const asked = (ctx: CallerContext, words: string) => updateTaskOp(ctx, { taskId: w.open.id, parent: words }).then(() => null, (e: { code: string; message: string }) => [e.code, e.message])
    const mine = connection(w.person.id)
    const refused = (words: string) => ['not_found', `There is no task with the key or id "${words}"; list_tasks shows each task's key`]
    for (const words of ['GROW-12', w.parent.id, 'NONE-1']) expect(await asked(mine, words)).toEqual(refused(words))
    // Its owner sees both projects; their connection, limited to one, puts nothing under a task of the other.
    expect(await asked(connection(w.owner.id, [w.shop.id]), 'GROW-12')).toEqual(refused('GROW-12'))
    expect(await asked(mine, 'shop-2')).toBeNull()
    expect((await prisma.task.findUniqueOrThrow({ where: { id: w.open.id } })).parentId).toBe(w.loose.id)
  })
})

describe('a task made under another', () => {
  it('by the page and by a tool; a parent they can’t open makes nothing', async () => {
    const made = await createTask({ projectId: w.shop.id, title: 'Made under it', parentId: w.open.id }, as(w.person))
    expect(made.parent).toMatchObject({ id: w.open.id, key: 'SHOP-3' })
    expect(await createTaskOp(connection(w.person.id), { projectId: w.shop.id, title: 'And by a tool', parent: 'SHOP-3' })).toMatchObject({ task: { parent: { key: 'SHOP-3', title: 'Checkout' } } })
    const before = await prisma.task.count()
    await expect(createTask({ projectId: w.shop.id, title: 'Under nothing', parentId: w.parent.id }, as(w.person))).rejects.toMatchObject({ statusCode: 404 })
    await expect(createTaskOp(connection(w.person.id), { projectId: w.shop.id, title: 'Under nothing', parent: 'GROW-12' })).rejects.toMatchObject({ code: 'not_found' })
    expect(await prisma.task.count()).toBe(before)
  })
})

describe('blocked by, in the tools @SC-2419', () => {
  it('names those it reaches and counts the rest; naming them all again leaves what it was not told of', async () => {
    await prisma.taskBlock.createMany({ data: [{ taskId: w.open.id, blockedById: w.parent.id }, { taskId: w.open.id, blockedById: w.loose.id }] })
    const mine = connection(w.person.id)
    const details = async (ctx: CallerContext) => {
      const { blockedBy, blockedByElsewhere } = await getTaskDetailsOp(ctx, { taskId: w.open.id })
      return { blockedBy, blockedByElsewhere }
    }
    const loose = { key: 'SHOP-2', title: 'Show the dates', state: 'TODO' }
    expect(await details(mine)).toEqual({ blockedBy: [loose], blockedByElsewhere: 1 })
    // Its owner sees both; a connection of theirs limited to one project is told as much as it reaches.
    expect(await details(connection(w.owner.id, [w.shop.id]))).toEqual({ blockedBy: [loose], blockedByElsewhere: 1 })
    expect((await details(connection(w.owner.id))).blockedBy.map(b => b.key).sort()).toEqual(['GROW-12', 'SHOP-2'])

    await updateTaskOp(mine, { taskId: w.open.id, blockedBy: ['SHOP-1'] })
    expect((await prisma.taskBlock.findMany({ where: { taskId: w.open.id } })).map(b => b.blockedById).sort()).toEqual([w.parent.id, w.task.id].sort())
    await updateTaskOp(mine, { taskId: w.open.id, blockedBy: [] })
    expect(await details(mine)).toEqual({ blockedBy: [], blockedByElsewhere: 1 })
  })

  it('one it can’t reach is refused as a key that names nothing, and a refusal makes no task @AS8', async () => {
    const mine = connection(w.person.id)
    const before = await prisma.task.count()
    const asked = (key: string) => createTaskOp(mine, { projectId: w.shop.id, title: 'New', blockedBy: [key] }).then(() => null, (e: { code: string; message: string }) => [e.code, e.message.replace(key, 'KEY')])
    expect(await asked('GROW-12')).toEqual(await asked('NONE-1'))
    expect((await asked('GROW-12'))![0]).toBe('not_found')
    expect(await prisma.task.count()).toBe(before)
    expect(await createTaskOp(mine, { projectId: w.shop.id, title: 'New', blockedBy: ['SHOP-3'] })).toMatchObject({ success: true })
  })
})

describe('a board filtered by a parent, in the tools @AS7 @SC-2414', () => {
  it('names the parent as the caller is shown it, and never by its id', async () => {
    const board = await prisma.board.create({ data: { projectId: w.shop.id, name: 'Pay in three', view: 'STATE', filter: { parentId: w.parent.id } } })
    for (const said of [await listBoardsOp(connection(w.person.id), { projectId: w.shop.id }), await getBoardOp(connection(w.person.id), { projectId: w.shop.id, boardId: board.id })]) {
      expect(JSON.stringify(said)).toContain('"filter":{"parent":{"title":"Pay in three","due":"2027-03-19"}}')
      for (const secret of giveAway()) expect(JSON.stringify(said), secret).not.toContain(secret)
    }
  })
})

describe('a board filtered by a parent, on the pages @AS7', () => {
  it('names the parent to who can open it, though it is in another project, and not at all to anyone else', async () => {
    const board = await prisma.board.create({ data: { projectId: w.shop.id, name: 'Instalments', view: 'STATE', filter: { parentId: w.parent.id } } })
    const reads = async (who: { id: string }) => [
      (await getBoardView({ boardId: board.id }, as(who))).filterParent,
      (await getBoardViews({ projectId: w.shop.id }, as(who))).find(b => b.id === board.id)!.filterParent,
      (await getBoardViewsAcrossProjects(undefined, as(who))).find(p => p.project.id === w.shop.id)!.boards.find(b => b.id === board.id)!.filterParent,
    ]
    const named = { id: w.parent.id, key: 'GROW-12', name: 'Pay in three' }
    expect(await reads(w.owner)).toEqual([named, named, named])
    expect(await reads(w.person)).toEqual([null, null, null])
  })
})
