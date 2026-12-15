/** A task's Progress and Subtasks, read across projects, and who added what is out of sight (tasks.md T6, T7; access.md A14, A16). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { getBoardView } from '../../boardViewOperations'
import { getTaskList } from '../../taskList/taskListQuery'
import { recordTaskActivity, personActor } from '../../taskActivity'
import { readPlanOf } from '../planRead'
import { beneath } from '../progress'
import { getSubtasks, getSubtasksOutOfSight, subtasksOutOfSight } from '../subtasks'
import { as, planWorld, refusal } from './planWorld'

async function opening() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day')
  const open = await w.task(w.bakery.id, 'Open the shop', { milestoneId: day.id })
  const kitchen = await w.task(w.bakery.id, 'Fit the kitchen', { parentId: open.id, state: 'DONE' })
  const oven = await w.task(w.ovens.id, 'Secret oven', { parentId: kitchen.id, planFinish: new Date('2027-05-11') })
  const van = await w.task(w.vans.id, 'Secret van', { parentId: open.id })
  const paint = await w.task(w.vans.id, 'Secret paint', { parentId: van.id, state: 'DONE' })
  return { ...w, day, open, kitchen, oven, van, paint }
}

describe("a task's subtasks @AS7 @SC-2415 @SC-2417", () => {
  it('say one total to everyone, and list those each reader sees, each with its own', async () => {
    const w = await opening()
    const owner = await getSubtasks({ taskId: w.open.id }, as(w.owner)), baker = await getSubtasks({ taskId: w.open.id }, as(w.baker))
    expect([owner.progress, owner.unseen]).toEqual([{ done: 2, total: 4, backlog: 0, todo: 2, inProgress: 0 }, 0])
    expect([baker.progress, baker.unseen]).toEqual([{ done: 2, total: 4, backlog: 0, todo: 0, inProgress: 0 }, 3])
    expect(owner.subtasks.map(s => [s.title, s.status, s.progress, s.project.name, s.mayPlan, s.mayTakeOff])).toEqual([
      ['Fit the kitchen', 'Done', { done: 0, total: 1 }, 'Bakery', true, true], ['Secret van', 'To do', { done: 1, total: 1 }, 'Vans', true, true],
    ])
    expect(baker.subtasks.map(s => s.title)).toEqual(['Fit the kitchen'])
    expect(owner.atRisk).toBe('Secret oven is due 10 days after Opening day')
    expect(baker.atRisk).toBe("A subtask you can't see is due after Opening day")
    const said = JSON.stringify([baker, await getSubtasksOutOfSight({ taskId: w.open.id }, as(w.baker))])
    for (const hidden of ['Secret', 'OVEN', 'VAN', 'Ovens', 'Vans', w.oven.id, w.van.id, w.paint.id, w.ovens.id, w.vans.id]) expect(said).not.toContain(hidden)
  })

  it('are listed in the order they were made, whatever changes after', async () => {
    const w = await opening()
    const last = await w.task(w.bakery.id, 'Hang the sign', { parentId: w.open.id })
    await prisma.task.update({ where: { id: w.kitchen.id }, data: { title: 'Fit the whole kitchen' } })
    expect((await getSubtasks({ taskId: w.open.id }, as(w.owner))).subtasks.map(s => s.id)).toEqual([w.kitchen.id, w.van.id, last.id])
  })

  it('are counted alike by the task, a list and a board: everything beneath, at every level', async () => {
    const w = await opening()
    await prisma.task.update({ where: { id: w.van.id }, data: { state: 'BACKLOG' } })
    const { progress } = await getSubtasks({ taskId: w.open.id }, as(w.baker))
    expect(progress).toEqual({ done: 2, total: 4, backlog: 0, todo: 0, inProgress: 0 })
    const listed = (await getTaskList({ projectId: w.bakery.id }, as(w.baker) as never)).rows
    expect(listed.find(r => r.id === w.open.id)!.progress).toEqual(progress)
    const board = await getBoardView({ projectId: w.bakery.id, kind: 'STATE' }, as(w.baker) as never)
    expect(board.columns.flatMap(c => c.cards).find(c => c.id === w.open.id)!.progress).toEqual({ done: 2, total: 4 })
  })

  it("say whose milestone it takes, by key only where it can be opened, and the milestone's name and date to whoever sees the task", async () => {
    const w = await opening()
    expect(await getSubtasks({ taskId: w.open.id }, as(w.baker))).toMatchObject({ milestone: { name: 'Opening day', key: `BAKE-${w.day.number}` }, milestoneFrom: null })
    expect((await getSubtasks({ taskId: w.oven.id }, as(w.owner))).milestoneFrom).toEqual({ key: `BAKE-${w.open.number}` })
    await prisma.projectMember.create({ data: { projectId: w.ovens.id, userId: w.outsider.id, role: 'VIEWER' } })
    const seen = await getSubtasks({ taskId: w.oven.id }, as(w.outsider))
    expect(seen.milestone).toEqual({ name: 'Opening day', date: new Date('2027-05-01'), released: false })
    expect(seen.milestoneFrom).toEqual({ key: null })
    expect(seen.atRisk).toBe('Due 10 days after Opening day')
  })

  it('are not there for who sees no task of the project, as for a task that does not exist; a project open to them shows them', async () => {
    const w = await opening()
    for (const read of [getSubtasks, getSubtasksOutOfSight]) {
      expect(await refusal(read({ taskId: w.open.id }, as(w.outsider)))).toEqual(await refusal(read({ taskId: 'no-such-task' }, as(w.owner))))
    }
    await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'OPEN' } })
    expect(await getSubtasks({ taskId: w.open.id }, as(w.outsider))).toMatchObject({ unseen: 3, subtasks: [{ title: 'Fit the kitchen', mayPlan: false, mayTakeOff: false }] })
  })
})

describe('who added what is out of sight @SC-2416', () => {
  it('is the person who last set its parent, else who made it, else nobody by name; and how many came with it', async () => {
    const w = await opening()
    await recordTaskActivity([
      { taskId: w.van.id, kind: 'CREATED', actor: personActor(w.outsider.id) },
      { taskId: w.van.id, kind: 'EDITED', actor: personActor(w.baker.id), detail: { fields: ['title'] } },
    ])
    const read = () => getSubtasksOutOfSight({ taskId: w.open.id }, as(w.baker))
    expect(await read()).toEqual({ mayRemove: true, addedBy: [
      { addedBy: w.outsider.id, userId: w.outsider.id, name: 'Una', count: 2, removable: true }, { addedBy: 'unknown', userId: null, name: 'Someone', count: 1, removable: false },
    ] })
    await recordTaskActivity({ taskId: w.van.id, kind: 'EDITED', actor: personActor(w.owner.id), detail: { fields: ['parentId'] } })
    expect((await read()).addedBy).toEqual([
      { addedBy: w.owner.id, userId: w.owner.id, name: 'Olive', count: 2, removable: true }, { addedBy: 'unknown', userId: null, name: 'Someone', count: 1, removable: false },
    ])
    expect(await subtasksOutOfSight(w.open.id, w.baker.id)).toMatchObject([{ taskIds: [w.van.id] }, { taskIds: [] }])
    expect((await getSubtasksOutOfSight({ taskId: w.open.id }, as(w.owner))).addedBy).toEqual([])
  })
})

it('a circle written by hand ends the read, each task visited once', async () => {
  const w = await opening()
  await prisma.task.update({ where: { id: w.open.id }, data: { parentId: w.paint.id } })
  const plan = await readPlanOf([w.kitchen.id])
  expect(plan.tasks.size).toBe(5)
  expect(beneath(plan, w.open.id)).toHaveLength(4)
})

describe('which subtask waits for which @SC-2468', () => {
  it('is said on the row, by the other row’s key, however deep the link; none inside one row, to one that is done, or to a task elsewhere', async () => {
    const w = await planWorld()
    const open = await w.task(w.bakery.id, 'Open the shop'), under = (parent: { id: string }, title: string, projectId = w.bakery.id) => w.task(projectId, title, { parentId: parent.id })
    const shop = await under(open, 'Shop'), bread = await under(open, 'Bread'), oven = await under(open, 'Oven'), away = await w.task(w.bakery.id, 'Away')
    const till = await under(shop, 'Till'), flour = await under(bread, 'Flour'), gas = await under(oven, 'Gas')
    const rows = async (who: { id: string } = w.baker) => Object.fromEntries((await getSubtasks({ taskId: open.id }, as(who))).subtasks.map(s => [s.title, s.waitsFor]))
    await w.block(till, flour)
    await w.block(shop, bread)
    await w.block(shop, till)
    await w.block(bread, away)
    expect(await rows()).toEqual({ Shop: [`BAKE-${bread.number}`], Bread: [], Oven: [] })
    await w.block(till, gas)
    expect((await rows()).Shop).toEqual([`BAKE-${bread.number}`, `BAKE-${oven.number}`])
    await prisma.task.update({ where: { id: gas.id }, data: { state: 'DONE' } })
    expect((await rows()).Shop).toEqual([`BAKE-${bread.number}`])
  })

  it("is not said where either end is out of the reader's sight, though both rows are in it @AS7", async () => {
    const w = await planWorld()
    const open = await w.task(w.bakery.id, 'Open the shop'), shop = await w.task(w.bakery.id, 'Shop', { parentId: open.id }), bread = await w.task(w.bakery.id, 'Bread', { parentId: open.id })
    const till = await w.task(w.ovens.id, 'Secret till', { parentId: shop.id }), yeast = await w.task(w.ovens.id, 'Secret yeast', { parentId: bread.id })
    await w.block(till, bread)
    await w.block(bread, till)
    await w.block(till, yeast)
    const rows = async (who: { id: string }) => (await getSubtasks({ taskId: open.id }, as(who))).subtasks.map(s => s.waitsFor)
    expect(await rows(w.baker)).toEqual([[], []])
    expect(await rows(w.owner)).toEqual([[`BAKE-${bread.number}`], [`BAKE-${shop.number}`]])
  })
})
