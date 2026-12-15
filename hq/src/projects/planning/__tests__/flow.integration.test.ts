/** What waits for what on the roadmap, lifted to its cards (roadmap.md RD8a, RD8b), and what is said where one end is out of sight (access.md A14). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { getReleasedMilestones, getRoadmap, type RoadmapArgs } from '../roadmapRead'
import type { RoadmapCard } from '../roadmapTypes'
import { as, planWorld } from './planWorld'

/** Opening day holds Shop > (kitchen, till) and Bread > (flour, secret yeast). Later holds Garden > fence. Nothing holds Signs. */
async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day'), later = await w.milestone(w.bakery.id, 'Later', { date: new Date('2027-06-01') })
  const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id }), bread = await w.epic(w.bakery.id, 'Bread', { milestoneId: day.id })
  const garden = await w.epic(w.bakery.id, 'Garden', { milestoneId: later.id }), signs = await w.epic(w.bakery.id, 'Signs')
  const under = (parent: { id: string }, title: string, projectId = w.bakery.id) => w.task(projectId, title, { parentId: parent.id })
  const kitchen = await under(shop, 'Kitchen'), till = await under(kitchen, 'Till'), flour = await under(bread, 'Flour'), fence = await under(garden, 'Fence')
  const yeast = await under(bread, 'Secret yeast', w.ovens.id), loose = await w.task(w.bakery.id, 'Loose', { milestoneId: day.id })
  const key = (t: { number: number }) => `BAKE-${t.number}`
  const named = (t: { number: number; title: string }) => ({ key: key(t), title: t.title })
  const cards = async (who: { id: string } = w.baker, args: RoadmapArgs = {}) => {
    const { groups } = await getRoadmap({ groupBy: 'date', flow: true, ...args }, as(who))
    return Object.fromEntries(groups.flatMap(g => [...g.sections.flatMap(s => s.cards), ...(g.none?.cards ?? [])]).map((c): [string, RoadmapCard] => [c.title, c]))
  }
  const flows = async (who?: { id: string }, args?: RoadmapArgs) => Object.fromEntries(Object.entries(await cards(who, args)).map(([title, c]) => [title, c.flow!]))
  return { ...w, day, later, shop, bread, garden, signs, kitchen, till, flour, fence, yeast, loose, key, named, cards, flows }
}
const NOTHING = { cards: [], elsewhere: [], unseen: 0, holdsUp: [], holdsUpUnseen: 0 }

describe('a link between two tasks @SC-2432', () => {
  it('is drawn between the cards they are in, however deep, several as one with each listed; and none inside one card', async () => {
    const w = await world()
    await w.block(w.till, w.flour)
    await w.block(w.kitchen, w.bread)
    await w.block(w.till, w.kitchen)
    const { Shop, Bread } = await w.flows()
    expect(Shop).toEqual({ ...NOTHING, cards: [{ id: w.bread.id, links: [{ waits: w.named(w.till), on: w.named(w.flour) }, { waits: w.named(w.kitchen), on: w.named(w.bread) }], count: 2 }] })
    expect(Bread).toEqual(NOTHING)
    expect((await w.cards(w.baker, { flow: false })).Shop).not.toHaveProperty('flow')
  })
  it('goes each way where two cards wait for each other through different tasks', async () => {
    const w = await world()
    await w.block(w.till, w.flour)
    await w.block(w.bread, w.kitchen)
    const { Shop, Bread } = await w.flows()
    expect([Shop!.cards.map(c => c.id), Bread!.cards.map(c => c.id)]).toEqual([[w.bread.id], [w.shop.id]])
  })
})

describe('what has no card here @SC-2432', () => {
  it('is the card it is in on its own milestone, or on none; or, in no epic, the task itself; and the other way it is held up', async () => {
    const w = await world()
    await w.block(w.till, w.fence)
    await w.block(w.till, w.signs)
    await w.block(w.till, w.loose)
    const { Shop, Garden, Signs } = await w.flows()
    const { flow: _, ownMilestone: __, ...garden } = (await w.cards()).Garden!
    expect(Shop!.elsewhere).toEqual([
      { ...garden, milestone: 'Later', where: 'another', links: [{ waits: w.named(w.till), on: w.named(w.fence) }], count: 1 },
      expect.objectContaining({ ...w.named(w.signs), id: w.signs.id, milestone: null, where: 'none', links: [{ waits: w.named(w.till), on: w.named(w.signs) }], count: 1 }),
      expect.objectContaining({ ...w.named(w.loose), id: w.loose.id, milestone: 'Opening day', where: 'here', type: { name: 'Task', kind: 'TASK' }, links: [{ waits: w.named(w.till), on: w.named(w.loose) }], count: 1 }),
    ])
    const shop = { id: w.shop.id, ...w.named(w.shop), milestone: 'Opening day' }
    expect([Garden!.holdsUp, Signs!.holdsUp]).toEqual([[shop], [shop]])
  })
  it('is still told where a filter hides its card, as hidden', async () => {
    const w = await world()
    await w.block(w.till, w.flour)
    await prisma.task.update({ where: { id: w.shop.id }, data: { priority: 'HIGH' } })
    const { Shop, Bread } = await w.flows(w.baker, { priorities: ['HIGH'] })
    expect(Bread).toBeUndefined()
    expect([Shop!.cards, Shop!.elsewhere]).toEqual([[], [expect.objectContaining({ id: w.bread.id, title: 'Bread', where: 'hidden', milestone: 'Opening day' })]])
  })
  it("in one project's roadmap, is what it is in elsewhere, and never the card that holds both", async () => {
    const w = await planWorld()
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const big = await w.initiative(w.bakery.id, 'Big', { milestoneId: day.id }), oven = await w.epic(w.ovens.id, 'Oven', { parentId: big.id })
    const gas = await w.epic(w.bakery.id, 'Gas', { parentId: big.id }), pipe = await w.task(w.bakery.id, 'Pipe', { parentId: gas.id })
    await w.block(oven, pipe)
    const { groups } = await getRoadmap({ projectId: w.ovens.id, flow: true }, as(w.owner))
    expect(groups[0]!.sections[0]!.cards.map(c => [c.title, c.flow!.elsewhere.map(e => e.title)])).toEqual([['Oven', ['Gas']]])
  })
  it('leaves out what was put away unfinished, and reads a released one the same', async () => {
    const w = await world()
    await w.block(w.till, w.flour)
    await w.block(w.till, w.fence)
    await prisma.task.update({ where: { id: w.fence.id }, data: { archived: true } })
    expect((await w.flows()).Shop).toMatchObject({ elsewhere: [], cards: [{ id: w.bread.id }] })
    await prisma.milestone.update({ where: { id: w.day.id }, data: { releasedAt: new Date() } })
    const { sections } = await getReleasedMilestones({ flow: true }, as(w.baker))
    expect(sections[0]!.cards.find(c => c.title === 'Shop')!.flow!.cards.map(c => c.id)).toEqual([w.bread.id])
  })
})

describe("a link one end of which the reader can't see @AS7 @SC-2432", () => {
  it('is a number on the card of the end they see, whichever that is, though the other is in a card they see', async () => {
    const w = await world()
    const far = await w.epic(w.vans.id, 'Secret van', { milestoneId: w.day.id })
    await w.block(w.till, w.yeast)
    await w.block(w.till, far)
    await w.block(w.yeast, w.fence)
    const said = await w.flows()
    expect(said).toEqual({ Shop: { ...NOTHING, unseen: 2 }, Bread: NOTHING, Garden: { ...NOTHING, holdsUpUnseen: 1 }, Signs: NOTHING })
    // To who sees both ends it is a link like any other.
    const all = await w.flows(w.owner)
    expect([all.Shop!.cards.map(c => c.id), all.Shop!.unseen, all.Garden!.holdsUp.map(h => h.title)]).toEqual([[w.bread.id, far.id], 0, ['Bread']])
  })
  it('is nothing at all where they see neither, and the number is the same whatever became of the other', async () => {
    const w = await world()
    const far = await w.epic(w.vans.id, 'Secret van', { milestoneId: w.day.id })
    await w.block(w.yeast, far)
    expect(Object.values(await w.flows())).toEqual([NOTHING, NOTHING, NOTHING, NOTHING])
    await w.block(w.till, far)
    const before = await w.flows()
    for (const data of [{ state: 'DONE' as const }, { state: 'TODO' as const, archived: true }]) {
      await prisma.task.update({ where: { id: far.id }, data })
      expect(await w.flows()).toEqual(before)
    }
  })
})

describe('where what a card waits for is, which its edge says @SC-2482', () => {
  /** Everything Shop waits for, by title: where each is. */
  const places = async (w: Awaited<ReturnType<typeof world>>, args?: RoadmapArgs) => Object.fromEntries((await w.flows(w.baker, args)).Shop!.elsewhere.map(e => [e.title, e.where]))
  it.each(['TODO', 'DONE'] as const)('is on this milestone, hidden by the filters, on another or on none, whatever it is called and whether or not it is done: %s', async (state) => {
    const w = await world()
    // Another milestone of the same name is another all the same.
    await prisma.milestone.update({ where: { id: w.later.id }, data: { name: 'Opening day' } })
    for (const on of [w.fence, w.signs, w.loose, w.flour]) await w.block(w.till, on)
    await prisma.task.updateMany({ where: { id: { in: [w.garden.id, w.fence.id, w.signs.id, w.loose.id, w.bread.id, w.flour.id] } }, data: { state } })
    await prisma.task.update({ where: { id: w.shop.id }, data: { priority: 'HIGH' } })
    expect(await places(w)).toEqual({ Garden: 'another', Signs: 'none', Loose: 'here' })
    expect(await places(w, { priorities: ['HIGH'] })).toEqual({ Garden: 'another', Signs: 'none', Loose: 'here', Bread: 'hidden' })
  })
  it('is on another one where the card it waits for is hidden there too', async () => {
    const w = await world()
    await w.block(w.till, w.fence)
    await prisma.task.update({ where: { id: w.shop.id }, data: { priority: 'HIGH' } })
    expect(await places(w, { priorities: ['HIGH'] })).toEqual({ Garden: 'another' })
  })
  it("is on this milestone where it is another project's, in one project's roadmap", async () => {
    const w = await world()
    const stove = await w.epic(w.ovens.id, 'Stove', { milestoneId: w.day.id })
    await w.block(stove, w.flour)
    const { groups } = await getRoadmap({ projectId: w.ovens.id, flow: true }, as(w.owner))
    expect(groups[0]!.sections[0]!.cards.find(c => c.title === 'Stove')!.flow!.elsewhere).toMatchObject([{ title: 'Bread', where: 'here' }])
  })
  it('is, with no milestone on either side, beside it and not from elsewhere', async () => {
    const w = await world()
    const bunting = await w.task(w.bakery.id, 'Bunting')
    await w.block(w.signs, bunting)
    expect((await w.flows()).Signs!.elsewhere).toMatchObject([{ title: 'Bunting', where: 'here', milestone: null }])
  })
})

describe('what a card shows of something elsewhere @SC-2483', () => {
  it('is what its own card shows, its counts and why it is at risk among them, by what the reader sees @AS7', async () => {
    const w = await world()
    await w.block(w.till, w.fence)
    await prisma.task.update({ where: { id: w.fence.id }, data: { state: 'DONE' } })
    await w.task(w.ovens.id, 'Secret gate', { parentId: w.garden.id, planFinish: new Date('2027-06-09') })
    for (const who of [w.baker, w.owner]) {
      const { Shop, Garden } = await w.cards(who), { flow: _, ownMilestone: __, ...own } = Garden!
      expect(own.progress).toEqual({ done: 1, total: 2 })
      expect(Shop!.flow!.elsewhere).toEqual([expect.objectContaining(own)])
    }
    const said = JSON.stringify(await getRoadmap({ flow: true }, as(w.baker)))
    expect(said).toContain("A subtask you can't see is due after Later")
    for (const hidden of ['Secret', 'OVEN', w.ovens.id]) expect(said).not.toContain(hidden)
  })
})
