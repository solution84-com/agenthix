/** What is in a milestone, as its page lists it (roadmap.md RD10c): its epics and initiatives, then what is in none; in sight and out of it. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { joinProjectAs } from '../../../test/factories'
import { milestoneAddress } from '../milestoneAddress'
import { getMilestoneElsewhere } from '../milestoneElsewhere'
import { getMilestoneByKey } from '../milestoneReads'
import { getRoadmap } from '../roadmapRead'
import { as, planWorld } from './planWorld'

/**
 * Opening day holds the epic Shop > Kitchen, done; the initiative Grow; the task Move > (Pack, done, and the epic Vans);
 * and Bread, done, which is under a task of the ovens on no milestone.
 */
async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day')
  const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id, planFinish: new Date('2027-04-20') })
  await w.task(w.bakery.id, 'Kitchen', { parentId: shop.id, state: 'DONE' })
  const grow = await w.initiative(w.bakery.id, 'Grow', { milestoneId: day.id, state: 'DONE' })
  const move = await w.task(w.bakery.id, 'Move', { milestoneId: day.id, planFinish: new Date('2027-05-04') })
  await w.task(w.bakery.id, 'Pack', { parentId: move.id, state: 'DONE' })
  const vans = await w.epic(w.bakery.id, 'Vans', { parentId: move.id })
  const secret = await w.task(w.ovens.id, 'Secret oven')
  const bread = await w.task(w.bakery.id, 'Bread', { milestoneId: day.id, parentId: secret.id, state: 'DONE' })
  return { ...w, day, shop, grow, move, vans, secret, bread, open: (who: { id: string } = w.baker) => getMilestoneByKey({ milestoneKey: `BAKE-${day.number}` }, as(who)) }
}
const titles = (tasks: { title: string }[]) => tasks.map(t => t.title)

describe("a milestone's two lists @SC-2486", () => {
  it('are its cards on the roadmap, an epic under a task among them, then the top one of what is in none, done ones last in each', async () => {
    const w = await world()
    const page = await w.open()
    expect([titles(page.tasks.cards), titles(page.tasks.ungrouped)]).toEqual([['Shop', 'Vans', 'Grow'], ['Move', 'Bread']])
    const section = (await getRoadmap({}, as(w.baker))).groups.flatMap(g => g.sections)[0]!
    expect(titles(page.tasks.cards)).toEqual(titles(section.cards))
    // Pack is under Move, so it is in that one's count and in the number the roadmap's card says.
    expect(page.ungroupedTasks).toEqual({ done: 2, total: 3, atRisk: 1 })
    expect(page.ungroupedTasks).toEqual(section.ungrouped)
    expect(page.tasks.ungrouped[0]).toMatchObject({ progress: { done: 1, total: 2 }, parent: null })
  })
  it('say what each is under as the reader may know it, with no id or key of one out of their sight @AS7', async () => {
    const w = await world()
    const parentOf = async (who?: { id: string }) => (await w.open(who)).tasks.ungrouped.find(t => t.title === 'Bread')!.parent
    expect(await parentOf()).toEqual({ name: 'Secret oven', date: null })
    expect(await parentOf(w.owner)).toMatchObject({ id: w.secret.id, key: `OVEN-${w.secret.number}` })
  })
  it('lose a task given a parent that is in a card of it, and keep one put under anything else', async () => {
    const w = await world()
    await prisma.task.update({ where: { id: w.move.id }, data: { parentId: w.shop.id } })
    await prisma.task.update({ where: { id: w.bread.id }, data: { parentId: (await w.epic(w.bakery.id, 'Later')).id } })
    expect(titles((await w.open()).tasks.ungrouped)).toEqual(['Bread'])
  })
  it('are the same two out of sight, of the tasks the person sees @AS7 @SC-2467', async () => {
    const w = await world()
    await w.task(w.ovens.id, 'Clean the flue', { milestoneId: w.day.id })
    await w.epic(w.ovens.id, 'Fit the oven', { milestoneId: w.day.id })
    await joinProjectAs(w.ovens.id, w.outsider.id, 'VIEWER')
    const page = await getMilestoneElsewhere({ address: milestoneAddress(w.day.id) }, as(w.outsider))
    expect(page).toMatchObject({ tasks: { cards: [{ title: 'Fit the oven' }], ungrouped: [{ title: 'Clean the flue' }] }, ungroupedTasks: { done: 0, total: 1, atRisk: 0 } })
    for (const hidden of ['BAKE', 'Bakery', 'Shop', 'Bread', w.bakery.id, w.day.id]) expect(JSON.stringify(page)).not.toContain(hidden)
  })
})
