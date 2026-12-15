/** Someone's own private tasks, and what others read: neither goes on a milestone or under a task of the other, by any way in (access.md A15). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../../test/db'
import { createProject, joinProjectAs } from '../../../test/factories'
import { changeTasksOp } from '../../../server/controlplane/changeTasksOp'
import { createTaskOp, updateTaskOp } from '../../../server/controlplane/taskWriteOps'
import type { CallerContext } from '../../../server/controlplane/types'
import { ctx } from '../../__tests__/projectsHarness'
import { createTask } from '../../actions'
import { updateTaskPlan } from '../../planOperations'
import { findTasks } from '../findTasks'
import { addToMilestone } from '../milestoneOperations'
import { getMilestoneChoices } from '../milestoneReads'
import { addSubtasks } from '../parentOperations'
import { planWorld, refusal } from './planWorld'

const connection = (userId: string) =>
  ({ kind: 'connection', connection: { connectionId: 'c', userId, role: 'MEMBER', groups: new Set(), projectIds: null } }) as unknown as CallerContext
const SAYS = "A task in Your space can't be due for a project's milestone: it would count in everyone's total. Nothing was changed."

/** Una only sees the bakery, whose milestone it is, plans the vans, and has a space and a project of her own. */
async function world() {
  const w = await planWorld()
  await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
  await joinProjectAs(w.vans.id, w.outsider.id, 'PLANNER')
  const own = (name: string, key: string, personalSpace: boolean) => createProject({ name, key, personalOwnerId: w.outsider.id, personalSpace, accessLevel: 'PRIVATE' })
  const space = await own('Mine', 'MINE', true), hobby = await own('Hobby', 'HOBBY', false)
  const day = await w.milestone(w.bakery.id, 'Opening day'), mine = await w.milestone(space.id, 'My day')
  const errand = await w.task(space.id, 'Errand'), kite = await w.task(hobby.id, 'Kite'), van = await w.task(w.vans.id, 'Van')
  return { ...w, me: ctx(w.outsider), tool: connection(w.outsider.id), space, hobby, day, mine, errand, kite, van }
}
const milestoneIdOf = async (id: string) => (await prisma.task.findUniqueOrThrow({ where: { id } })).milestoneId

describe("a private task and a project's milestone @SC-2469", () => {
  it('is refused in the same words by every way there, for Your space and a personal project, and nothing is made or moved', async () => {
    const w = await world()
    for (const [projectId, taskId] of [[w.space.id, w.errand.id], [w.hobby.id, w.kite.id]] as const) {
      for (const call of [
        () => updateTaskPlan({ taskId, milestoneId: w.day.id, planFinish: '2027-01-01' }, w.me), () => addToMilestone({ milestoneId: w.day.id, taskIds: [taskId] }, w.me), () => addToMilestone({ milestoneId: w.day.id, taskIds: [w.van.id, taskId] }, w.me),
        () => createTask({ projectId, title: 'New', milestoneId: w.day.id } as never, w.me),
      ]) expect(await refusal(call())).toEqual([409, SAYS])
      for (const call of [() => updateTaskOp(w.tool, { taskId, milestoneId: `BAKE-${w.day.number}`, title: 'Renamed' }), () => createTaskOp(w.tool, { projectId, title: 'New', milestoneId: w.day.id })]) {
        await expect(call()).rejects.toMatchObject({ code: 'conflict', message: SAYS })
      }
      expect(await prisma.task.findUniqueOrThrow({ where: { id: taskId } })).toMatchObject({ milestoneId: null, planFinish: null, title: expect.not.stringContaining('Renamed') })
    }
    expect(await milestoneIdOf(w.van.id)).toBeNull()
    expect([await prisma.task.count({ where: { title: 'New' } }), await prisma.milestoneActivity.count()]).toEqual([0, 0])
  })

  it('keeps a project\'s task off a private milestone, in the same words by every way there', async () => {
    const w = await world()
    const words = "A project's task can't be due for a milestone in Your space: the project's people would see its name. Nothing was changed."
    for (const call of [
      () => updateTaskPlan({ taskId: w.van.id, milestoneId: w.mine.id }, w.me), () => addToMilestone({ milestoneId: w.mine.id, taskIds: [w.kite.id, w.van.id] }, w.me),
      () => createTask({ projectId: w.vans.id, title: 'New', milestoneId: w.mine.id } as never, w.me),
    ]) expect(await refusal(call())).toEqual([409, words])
    await expect(updateTaskOp(w.tool, { taskId: w.van.id, milestoneId: w.mine.id })).rejects.toMatchObject({ code: 'conflict', message: words })
    expect([await milestoneIdOf(w.van.id), await milestoneIdOf(w.kite.id), await prisma.task.count({ where: { title: 'New' } })]).toEqual([null, null, 0])
  })

  it('is taken by a milestone of their own, from either of theirs', async () => {
    const w = await world()
    await updateTaskPlan({ taskId: w.errand.id, milestoneId: w.mine.id }, w.me)
    expect(await addToMilestone({ milestoneId: w.mine.id, taskIds: [w.kite.id] }, w.me)).toEqual({ added: 1 })
    expect(await Promise.all([w.errand, w.kite].map(t => milestoneIdOf(t.id)))).toEqual([w.mine.id, w.mine.id])
  })

  it('stays where it is already, and may come off', async () => {
    const w = await world()
    await prisma.task.update({ where: { id: w.errand.id }, data: { milestoneId: w.day.id } })
    await updateTaskPlan({ taskId: w.errand.id, milestoneId: w.day.id, planFinish: '2027-01-01' }, w.me)
    expect(await milestoneIdOf(w.errand.id)).toBe(w.day.id)
    await updateTaskPlan({ taskId: w.errand.id, milestoneId: null }, w.me)
    expect(await milestoneIdOf(w.errand.id)).toBeNull()
  })

  it('is offered their own milestones alone; a task of any other project, every one they can open that isn\'t theirs alone', async () => {
    const w = await world()
    const offered = async (projectId?: string, who = w.me) => (await getMilestoneChoices(projectId === undefined ? undefined : { projectId }, who)).map(m => m.name).sort()
    for (const projectId of [w.space.id, w.hobby.id]) expect(await offered(projectId)).toEqual(['My day'])
    expect(await offered(w.vans.id)).toEqual(['Opening day'])
    expect(await offered()).toEqual(['My day', 'Opening day'])
    // Naming someone else's own space says nothing of it.
    expect(await offered(w.space.id, ctx(w.baker))).toEqual(await offered('none', ctx(w.baker)))
  })
})

const UNDER = "A task in Your space can't go under a project's task: it would count in everyone's total. Nothing was changed."
const parentOf = async (id: string) => (await prisma.task.findUniqueOrThrow({ where: { id } })).parentId

describe("a private task and a project's task @SC-2478", () => {
  it('is refused in the same words by every way under it, for Your space and a personal project, and nothing is made or moved', async () => {
    const w = await world()
    const oven = await w.task(w.bakery.id, 'Oven')
    for (const [projectId, taskId] of [[w.space.id, w.errand.id], [w.hobby.id, w.kite.id]] as const) {
      for (const call of [
        () => updateTaskPlan({ taskId, parentId: oven.id, planFinish: '2027-01-01' }, w.me), () => addSubtasks({ taskId: oven.id, subtaskIds: [w.van.id, taskId] }, w.me),
        () => createTask({ projectId, title: 'New', parentId: oven.id } as never, w.me),
      ]) expect(await refusal(call())).toEqual([409, UNDER])
      for (const call of [
        () => updateTaskOp(w.tool, { taskId, parent: oven.id, title: 'Renamed' }), () => createTaskOp(w.tool, { projectId, title: 'New', parent: oven.id }),
        () => changeTasksOp(w.tool, { taskIds: [taskId], parent: oven.id, state: 'IN_PROGRESS' }),
      ]) await expect(call()).rejects.toMatchObject({ code: 'conflict', message: UNDER })
      expect(await prisma.task.findUniqueOrThrow({ where: { id: taskId } })).toMatchObject({ parentId: null, planFinish: null, state: 'TODO', title: expect.not.stringContaining('Renamed') })
    }
    expect([await parentOf(w.van.id), await prisma.task.count({ where: { title: 'New' } })]).toEqual([null, 0])
  })

  it('keeps a project\'s task from going under a private one, in the same words by every way there', async () => {
    const w = await world()
    const words = "A project's task can't go under one in Your space: the project's people would see its name. Nothing was changed."
    for (const call of [
      () => updateTaskPlan({ taskId: w.van.id, parentId: w.errand.id }, w.me), () => addSubtasks({ taskId: w.errand.id, subtaskIds: [w.kite.id, w.van.id] }, w.me),
      () => createTask({ projectId: w.vans.id, title: 'New', parentId: w.errand.id } as never, w.me),
    ]) expect(await refusal(call())).toEqual([409, words])
    for (const call of [() => updateTaskOp(w.tool, { taskId: w.van.id, parent: w.errand.id }), () => createTaskOp(w.tool, { projectId: w.vans.id, title: 'New', parent: w.errand.id }), () => changeTasksOp(w.tool, { taskIds: [w.van.id], parent: w.errand.id })]) {
      await expect(call()).rejects.toMatchObject({ code: 'conflict', message: words })
    }
    expect([await parentOf(w.van.id), await parentOf(w.kite.id), await prisma.task.count({ where: { title: 'New' } })]).toEqual([null, null, 0])
    // One there already stays, and may come off.
    await prisma.task.update({ where: { id: w.van.id }, data: { parentId: w.errand.id } })
    await updateTaskPlan({ taskId: w.van.id, parentId: w.errand.id, planFinish: '2027-01-01' }, w.me)
    await updateTaskPlan({ taskId: w.van.id, parentId: null }, w.me)
    expect(await parentOf(w.van.id)).toBeNull()
  })

  it('goes under their own tasks, from either of theirs; stays where it is already; and may come off', async () => {
    const w = await world()
    await updateTaskPlan({ taskId: w.kite.id, parentId: w.errand.id }, w.me)
    expect(await parentOf(w.kite.id)).toBe(w.errand.id)
    const oven = await w.task(w.bakery.id, 'Oven')
    await prisma.task.update({ where: { id: w.kite.id }, data: { parentId: oven.id } })
    await updateTaskPlan({ taskId: w.kite.id, parentId: oven.id, planFinish: '2027-01-01' }, w.me)
    expect(await parentOf(w.kite.id)).toBe(oven.id)
    await updateTaskPlan({ taskId: w.kite.id, parentId: null }, w.me)
    expect(await parentOf(w.kite.id)).toBeNull()
  })

  it('may be named again by the agents\' tool where it is, which changes nothing of it', async () => {
    const w = await world()
    const oven = await w.task(w.bakery.id, 'Oven')
    await prisma.task.update({ where: { id: w.kite.id }, data: { parentId: oven.id } })
    expect(await changeTasksOp(w.tool, { taskIds: [w.kite.id], parent: oven.id, state: 'IN_PROGRESS' })).toMatchObject({ success: true, notChanged: [] })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: w.kite.id } })).toMatchObject({ parentId: oven.id, state: 'IN_PROGRESS' })
  })

  it('a search for what may be due says nothing of a task it is told of, seen or not', async () => {
    const w = await world()
    const hidden = await createProject({ name: 'Hidden', key: 'HID', accessLevel: 'PRIVATE' })
    const theirs = await w.task(hidden.id, 'Secret')
    const found = (taskId?: string) => findTasks({ as: 'due', milestoneId: w.day.id, taskId }, w.me)
    expect(await found(theirs.id)).toEqual(await found())
    expect(await found('nobody')).toEqual(await found())
    expect((await refusal(findTasks({ as: 'due', milestoneId: w.day.id, taskId: {} as never }, w.me)))?.[0]).toBe(400)
  })

  it('is offered their own tasks alone as a parent, and is not offered as a subtask of a project\'s', async () => {
    const w = await world()
    await w.task(w.bakery.id, 'Oven')
    const names = async (args: Parameters<typeof findTasks>[0]) => (await findTasks(args, w.me)).map(t => t.title).sort()
    expect(await names({ as: 'parent', taskId: w.errand.id })).toEqual(['Kite'])
    expect(await names({ as: 'parent', projectId: w.space.id })).toEqual(['Errand', 'Kite'])
    for (const args of [{ as: 'parent', taskId: w.van.id }, { as: 'parent', projectId: w.vans.id }] as const) {
      expect(await names(args)).toContain('Oven')
      expect(await names(args)).not.toContain('Errand')
    }
    // A list's filter names no task: any parent may be looked under.
    expect(await names({ as: 'parent' })).toEqual(expect.arrayContaining(['Errand', 'Oven']))
    expect(await names({ as: 'subtask', taskId: w.van.id })).toEqual([])
    expect(await names({ as: 'subtask', taskId: w.errand.id })).toEqual(['Kite'])
  })
})
