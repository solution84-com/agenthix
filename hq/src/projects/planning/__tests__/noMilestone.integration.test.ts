/** What has no milestone, accounted for in every view and listed (roadmap.md RD4a, RD5). */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { joinProjectAs } from '../../../test/factories'
import { getNoMilestoneTasks } from '../noMilestoneRead'
import { getRoadmap, type RoadmapArgs } from '../roadmapRead'
import { as, planWorld, refusal, type PlanWorld } from './planWorld'

let w: PlanWorld
beforeEach(async () => { w = await planWorld() })
const nones = async (args: Parameters<typeof getRoadmap>[0] = {}, who = w.owner) => (await getRoadmap(args, as(who))).groups.flatMap(g => (g.none ? [g.none] : []))

/** Shop (an epic) > oven, and a subtask due for a milestone; bread > flour, and salt, in no epic. */
async function plan() {
  const day = await w.milestone(w.bakery.id, 'Opening day')
  const shop = await w.epic(w.bakery.id, 'Shop')
  await w.task(w.bakery.id, 'Oven', { parentId: shop.id, state: 'DONE', archived: true })
  await w.task(w.bakery.id, 'Signs', { parentId: shop.id, milestoneId: day.id })
  const bread = await w.task(w.bakery.id, 'Bread')
  const flour = await w.task(w.bakery.id, 'Flour', { parentId: bread.id, state: 'DONE' })
  const salt = await w.task(w.bakery.id, 'Salt', { planFinish: new Date('2027-01-01') })
  await w.task(w.bakery.id, 'Given up', { archived: true })
  return { day, shop, bread, flour, salt }
}

describe('what has no milestone @SC-2601', () => {
  it('is the same in Cards, Flow and Timeline: its ungrouped tasks, and a total that is those, its cards and what is beneath them', async () => {
    await plan()
    const looks: RoadmapArgs[] = [{}, { flow: true }, { dates: true }]
    for (const look of looks) {
      for (const args of [{ ...look }, { ...look, groupBy: 'date' as const }, { ...look, groupBy: 'product' as const }, { ...look, projectId: w.bakery.id }]) {
        expect(await nones(args)).toMatchObject([{ cards: [{ title: 'Shop' }], ungrouped: { done: 1, total: 3, atRisk: 0 }, total: { done: 2, total: 5, atRisk: 0 } }])
      }
    }
  })

  it('is there for a project with neither an epic nor a milestone, each project’s its own, and no filter of cards changes it', async () => {
    await plan()
    await w.task(w.vans.id, 'Wash the van')
    const { groups } = await getRoadmap({ groupBy: 'project' }, as(w.owner))
    expect(new Map(groups.map(g => [g.project!.key, g.none?.ungrouped.total]))).toEqual(new Map([['BAKE', 3], ['VAN', 1]]))
    expect((await nones({ groupBy: 'date', priorities: ['HIGH'] }))[0]).toMatchObject({ cards: [], hidden: 1, ungrouped: { total: 4 }, total: { total: 6 } })
    expect(await nones({ groupBy: 'date', noMilestone: false })).toEqual([])
  })

  it('by product, has in each group the total of its own cards, and its ungrouped tasks under No product alone @SC-2601', async () => {
    const { shop } = await plan()
    await w.epic(w.bakery.id, 'Garden')
    const product = await prisma.product.create({ data: { name: 'Cakes', slug: 'cakes', tasks: { create: { taskId: shop.id } } } })
    const { groups } = await getRoadmap({ groupBy: 'product' }, as(w.owner))
    expect(groups.map(g => [g.product?.id, g.none?.cards.map(c => c.title), g.none?.ungrouped.total, g.none?.total])).toEqual([
      [product.id, ['Shop'], 0, { done: 1, total: 2, atRisk: 0 }], [undefined, ['Garden'], 3, { done: 1, total: 4, atRisk: 0 }],
    ])
  })

  it('is listed, the top one of each, open ones first by when they are due, with what each is under and the epics beside them', async () => {
    const { shop } = await plan()
    const all = await getNoMilestoneTasks({}, as(w.owner))
    expect(all).toMatchObject({ left: 0, ungroupedTasks: (await nones({ groupBy: 'date' }))[0]!.ungrouped, cards: [{ id: shop.id }], ungrouped: [{ title: 'Salt', parent: null }, { title: 'Bread', progress: { done: 1, total: 1 } }] })
    expect(await getNoMilestoneTasks({ limit: 1 }, as(w.owner))).toMatchObject({ left: 1, ungrouped: [{ title: 'Salt' }], ungroupedTasks: { total: 3 } })
    expect(await refusal(getNoMilestoneTasks({ limit: 0 }, as(w.owner)))).toEqual([400, 'limit is how many to list'])
  })

  it('is of the project named, or of those chosen, and says nothing of one out of sight @AS7', async () => {
    await plan()
    await w.task(w.vans.id, 'Secret van')
    const names = async (args: Parameters<typeof getNoMilestoneTasks>[0], who: { id: string }) => (await getNoMilestoneTasks(args, as(who))).ungrouped.map(t => t.title)
    expect(await names({ projectId: w.vans.id }, w.owner)).toEqual(['Secret van'])
    expect(await names({ from: ['VAN'] }, w.owner)).toEqual(['Secret van'])
    expect(await names({}, w.baker)).toEqual(['Salt', 'Bread'])
    expect(await names({ from: ['VAN'] }, w.baker)).toEqual([])
    expect((await refusal(getNoMilestoneTasks({ projectId: w.vans.id }, as(w.baker))))![0]).toBe(404)
    // Someone who only views is listed them, and may change none.
    await joinProjectAs(w.vans.id, w.outsider.id, 'VIEWER')
    expect((await getNoMilestoneTasks({}, as(w.outsider))).ungrouped).toMatchObject([{ title: 'Secret van', mayPlan: false }])
  })
})
