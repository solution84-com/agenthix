/** Putting tasks that are there already on a milestone, from its page (roadmap.md RD10b; access.md A15). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { createProject, joinProjectAs } from '../../../test/factories'
import { findTasks } from '../findTasks'
import { addToMilestone, TASKS_AT_ONCE } from '../milestoneOperations'
import { as, planWorld, refusal } from './planWorld'

/** Una only sees the bakery, whose milestone it is, and plans the vans. */
async function world() {
  const w = await planWorld()
  await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
  await joinProjectAs(w.vans.id, w.outsider.id, 'PLANNER')
  const day = await w.milestone(w.bakery.id, 'Opening day'), round = await w.milestone(w.vans.id, 'First round')
  const van = await w.task(w.vans.id, 'Buy a van'), paint = await w.task(w.vans.id, 'Paint it', { milestoneId: round.id }), bread = await w.task(w.bakery.id, 'Choose the bread')
  const onIt = async () => (await prisma.task.findMany({ where: { milestoneId: day.id }, orderBy: { number: 'asc' }, select: { title: true } })).map(t => t.title)
  const add = (taskIds: string[], who: { id: string } = w.outsider, milestoneId = day.id) => addToMilestone({ milestoneId, taskIds }, as(who))
  return { ...w, day, round, van, paint, bread, onIt, add }
}

describe('adding tasks to a milestone @SC-2469', () => {
  it('is for who plans each task, though they only see the milestone; one on another moves from it, and both sides say who did it', async () => {
    const w = await world()
    expect(await w.add([w.van.id, w.paint.id, w.van.id])).toEqual({ added: 2 })
    expect(await w.onIt()).toEqual(['Buy a van', 'Paint it'])
    const said = await prisma.milestoneActivity.findMany({ where: { taskId: w.paint.id }, orderBy: { kind: 'asc' }, select: { milestoneId: true, kind: true, userId: true } })
    expect(said).toEqual(expect.arrayContaining([{ milestoneId: w.day.id, kind: 'TASK_ADDED', userId: w.outsider.id }, { milestoneId: w.round.id, kind: 'TASK_TAKEN_OFF', userId: w.outsider.id }]))
    expect(await prisma.taskActivity.findMany({ where: { taskId: w.van.id }, select: { userId: true, detail: true } })).toEqual([{ userId: w.outsider.id, detail: { fields: ['milestoneId'] } }])
    // Again, nothing changes and nothing is said.
    expect(await w.add([w.van.id])).toEqual({ added: 0 })
    expect(await prisma.taskActivity.count({ where: { taskId: w.van.id } })).toBe(1)
  })
  it('is all of them or none', async () => {
    const w = await world()
    expect((await refusal(w.add([w.van.id, w.bread.id])))?.[0]).toBe(403)
    expect((await refusal(w.add([w.van.id, 'none'])))?.[0]).toBe(404)
    expect(await w.onIt()).toEqual([])
    expect((await refusal(w.add([])))?.[0]).toBe(400)
    expect((await refusal(w.add(Array.from({ length: TASKS_AT_ONCE + 1 }, (_, n) => `t${n}`))))?.[0]).toBe(400)
  })
  it('takes none once released, nor in a closed project, whoever asks', async () => {
    const w = await world()
    await prisma.milestone.update({ where: { id: w.day.id }, data: { releasedAt: new Date() } })
    expect(await refusal(w.add([w.van.id]))).toEqual([409, expect.stringContaining('has been released')])
    await prisma.milestone.update({ where: { id: w.day.id }, data: { releasedAt: null } })
    await prisma.project.update({ where: { id: w.bakery.id }, data: { closedAt: new Date() } })
    for (const who of [w.outsider, w.owner]) expect(await refusal(w.add([w.van.id], who))).toEqual([409, expect.stringContaining('closed project')])
    expect(await w.onIt()).toEqual([])
  })
  it("answers one they can't see as one that isn't there, whatever they would put on it @AS7 @AS8", async () => {
    const w = await world()
    const theirs = await w.milestone(w.ovens.id, 'Their day')
    for (const taskIds of [[w.van.id], [], ['none']]) {
      const missing = await refusal(w.add(taskIds, w.outsider, 'none'))
      expect(missing?.[0]).toBe(404)
      for (const named of [theirs.id, `OVEN-${theirs.number}`]) expect(await refusal(w.add(taskIds, w.outsider, named))).toEqual(missing)
    }
  })
})

describe('finding them @SC-2469', () => {
  it('offers tasks of the projects they plan in that are not on it, by themselves or from above, each with the milestone it would move from', async () => {
    const w = await world()
    await prisma.task.update({ where: { id: w.van.id }, data: { milestoneId: w.day.id } })
    await w.task(w.vans.id, 'Under the van', { parentId: w.van.id })
    const find = (milestoneId: string, who = w.outsider) => findTasks({ as: 'due', milestoneId }, as(who))
    expect((await find(w.day.id)).map(t => [t.title, t.milestone?.name])).toEqual([['Paint it', 'First round']])
    const theirs = await w.milestone(w.ovens.id, 'Their day')
    expect(await refusal(find(theirs.id))).toEqual(await refusal(find('none')))
    // Of one it is on that they can't see: its name alone.
    await prisma.task.update({ where: { id: w.paint.id }, data: { milestoneId: theirs.id } })
    const [paint] = await find(w.day.id)
    expect(paint).toEqual({
      id: w.paint.id, key: `VAN-${w.paint.number}`, title: 'Paint it', type: null, state: 'TODO', project: { id: w.vans.id, key: 'VAN', name: 'Vans' }, parent: null, milestone: { name: 'Their day' }, operational: false,
    })
    // Released, it keeps what it has (RD11): neither that nor what takes it from there is offered.
    await w.task(w.vans.id, 'Under the paint', { parentId: w.paint.id })
    expect((await find(w.day.id)).map(t => t.title).sort()).toEqual(['Paint it', 'Under the paint'])
    await prisma.milestone.update({ where: { id: theirs.id }, data: { releasedAt: new Date('2027-05-09T10:00:00Z') } })
    expect(await find(w.day.id)).toEqual([])
  })
  it('offers none of their own private tasks for a milestone others read, and those alone for one of their own @SC-2469', async () => {
    const w = await world()
    const own = async (name: string) => createProject({ name, key: name.toUpperCase(), personalOwnerId: w.outsider.id, accessLevel: 'PRIVATE' })
    const space = await own('Mine'), other = await own('Other')
    await w.task(space.id, 'Private errand')
    await w.task(other.id, 'Private plan')
    const mine = await w.milestone(space.id, 'My day')
    const find = async (milestoneId: string) => (await findTasks({ as: 'due', milestoneId }, as(w.outsider))).map(t => t.title).sort()
    expect(await find(w.day.id)).toEqual(['Buy a van', 'Paint it'])
    expect(await find(mine.id)).toEqual(['Private errand', 'Private plan'])
  })
})
