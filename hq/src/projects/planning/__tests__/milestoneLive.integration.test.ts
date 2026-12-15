/**
 * A milestone's change arrives live (roadmap.md RD10; access.md A8, A14): each project that shows it is told that
 * something of it changed, in its own room, which only who sees its tasks may join. Nothing says what, or where.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const emit = vi.hoisted(() => vi.fn())
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: emit }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { isAuthorizedForBoardRoom } from '../../../server/roomAccess'
import { updateTaskPlan } from '../../planOperations'
import { ctx } from '../../__tests__/projectsHarness'
import { createMilestone, deleteMilestone, releaseMilestone, reopenMilestone, takeOffMilestone, updateMilestone } from '../milestoneOperations'
import { planWorld, refusal } from './planWorld'

const told = () => {
  // Each telling is one room's id and no more.
  for (const args of emit.mock.calls) expect(args).toEqual([expect.any(String)])
  const rooms = [...new Set(emit.mock.calls.map(([room]) => room as string))].sort()
  emit.mockClear()
  return rooms
}
beforeEach(() => { emit.mockClear() })

async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day')
  // In the ovens' project, and, with no milestone of its own beneath it, in the vans'.
  const oven = await w.task(w.ovens.id, 'Heat the oven', { milestoneId: day.id })
  await w.task(w.vans.id, 'Bring the oven', { parentId: oven.id })
  const all = [w.bakery.id, w.ovens.id, w.vans.id].sort()
  return { ...w, day, oven, all }
}

describe("a milestone's change", () => {
  it('is told to its project, and to each project with a task due for it, by itself or by what it is under', async () => {
    const w = await world(), id = { milestoneId: w.day.id }, baker = ctx(w.baker)
    await updateMilestone({ ...id, name: 'Grand opening' }, baker)
    expect(told()).toEqual(w.all)
    await releaseMilestone(id, baker)
    expect(told()).toEqual(w.all)
    await reopenMilestone(id, baker)
    expect(told()).toEqual(w.all)
    await deleteMilestone(id, baker)
    expect(told()).toEqual(w.all)
  })

  it('made, is told to its own project alone', async () => {
    const w = await world()
    await createMilestone({ projectId: w.bakery.id, name: 'Next' }, ctx(w.baker))
    expect(told()).toEqual([w.bakery.id])
  })

  it('by a task put on it, moved to another or taken off, is told to both milestones’ projects', async () => {
    const w = await world(), other = await w.milestone(w.vans.id, 'Vans ready')
    const bread = await w.task(w.bakery.id, 'Choose the bread')
    await updateTaskPlan({ taskId: bread.id, milestoneId: other.id }, ctx(w.owner))
    expect(told()).toEqual([w.bakery.id, w.vans.id].sort())
    await updateTaskPlan({ taskId: w.oven.id, milestoneId: other.id }, ctx(w.owner))
    expect(told()).toEqual(w.all)
    await takeOffMilestone({ milestoneId: other.id, taskId: w.oven.id }, ctx(w.owner))
    expect(told()).toEqual(w.all)
  })

  it('refused, is told to nobody', async () => {
    const w = await world()
    expect((await refusal(updateMilestone({ milestoneId: w.day.id, name: 'Mine' }, ctx(w.outsider))))?.[0]).toBe(404)
    expect(told()).toEqual([])
  })

  it('reaches only who sees the tasks of a room’s project: the planner of the milestone hears its own, and not the others', async () => {
    const w = await world()
    await updateMilestone({ milestoneId: w.day.id, date: null }, ctx(w.owner))
    const rooms = told()
    const heard = async (who: { id: string }) => (await Promise.all(rooms.map(async room => ((await isAuthorizedForBoardRoom(room, who.id)) ? [room] : [])))).flat()
    expect(await heard(w.baker)).toEqual([w.bakery.id])
    expect(await heard(w.owner)).toEqual(w.all)
    expect(await heard(w.outsider)).toEqual([])
  })
})
