/** The roadmap's read, for every project a person sees and for one: its sections, cards and counts, and the flow (RD2 to RD5, RD8; access.md A14). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { joinProjectAs } from '../../../test/factories'
import { getReleasedMilestones, getRoadmap, RELEASED_PAGE, type Roadmap } from '../roadmapRead'
import { as, daysFrom, planWorld, refusal } from './planWorld'

/** Opening day holds: open > (kitchen, secret oven > brick), bread. First delivery holds: van. */
async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day'), delivery = await w.milestone(w.vans.id, 'First delivery', { date: new Date('2027-04-01') })
  const some = await w.milestone(w.bakery.id, 'Some day', { date: null })
  const open = await w.task(w.bakery.id, 'Open the shop', { milestoneId: day.id, planFinish: new Date('2027-04-20') })
  const kitchen = await w.task(w.bakery.id, 'Fit the kitchen', { parentId: open.id, state: 'DONE' })
  const oven = await w.task(w.ovens.id, 'Secret oven', { parentId: open.id, planFinish: new Date('2027-05-03') })
  const brick = await w.task(w.ovens.id, 'Secret brick', { parentId: oven.id, state: 'DONE' })
  const bread = await w.task(w.bakery.id, 'Choose the bread', { milestoneId: day.id, state: 'DONE' })
  const van = await w.task(w.vans.id, 'Secret van', { milestoneId: delivery.id, planFinish: new Date('2027-03-01') })
  return { ...w, day, delivery, some, open, kitchen, oven, brick, bread, van }
}
const shape = (r: Pick<Roadmap, 'sections'>) => r.sections.map(s => [s.milestone.name, s.progress.done, s.progress.total, s.unseen, s.whole, s.cards.map(c => c.title)])

describe('the roadmap @AS7 @SC-2430 @SC-2431', () => {
  it('has every milestone of the projects a person sees, next first and undated last, each with one card for each thing', async () => {
    const w = await world()
    expect(shape(await getRoadmap(undefined, as(w.owner)))).toEqual([
      ['First delivery', 0, 1, 0, true, ['Secret van']], ['Opening day', 3, 5, 0, true, ['Open the shop', 'Choose the bread']], ['Some day', 0, 0, 0, true, []],
    ])
    const baker = await getRoadmap(undefined, as(w.baker))
    expect(shape(baker)).toEqual([['Opening day', 3, 5, 2, true, ['Open the shop', 'Choose the bread']], ['Some day', 0, 0, 0, true, []]])
    expect(baker.sections[0]).toMatchObject({
      atRisk: 1, mayPlan: true, milestone: { id: w.day.id, key: `BAKE-${w.day.number}`, date: '2027-05-01', project: { name: 'Bakery' } },
      cards: [{ key: `BAKE-${w.open.number}`, status: 'To do', due: '2027-04-20', progress: { done: 2, total: 3 }, atRisk: "A subtask you can't see is due after Opening day" }, { progress: null }],
    })
    for (const hidden of ['Secret', 'OVEN', 'VAN', 'First delivery', w.oven.id, w.brick.id, w.van.id, w.delivery.id]) expect(JSON.stringify(baker)).not.toContain(hidden)
    expect(await getRoadmap(undefined, as(w.outsider))).toEqual({ sections: [], released: 0 })
  })

  it("shows a milestone they can't open by name and date, with their own part, and nothing of the rest", async () => {
    const w = await world()
    await joinProjectAs(w.ovens.id, w.outsider.id, 'VIEWER')
    const seen = await getRoadmap(undefined, as(w.outsider))
    expect(shape(seen)).toEqual([['Opening day', 1, 2, 0, false, ['Secret oven']]])
    expect(seen.sections[0]!.milestone).toEqual({ name: 'Opening day', date: '2027-05-01', releasedAt: null })
    expect(seen.sections[0]).toMatchObject({ mayPlan: false, cards: [{ atRisk: 'Due 2 days after Opening day', mayPlan: false }] })
    expect(await getRoadmap({ projectId: w.ovens.id }, as(w.outsider))).toEqual(seen)
    for (const hidden of ['Bakery', 'BAKE', 'Open the shop', w.day.id, w.bakery.id, w.open.id]) expect(JSON.stringify(seen)).not.toContain(hidden)
  })

  it("for one project: its own milestones whole, another's with the project's part alone, whoever looks", async () => {
    const w = await world()
    await prisma.task.update({ where: { id: w.van.id }, data: { milestoneId: w.day.id } })
    expect(shape(await getRoadmap({ projectId: w.vans.id }, as(w.owner)))).toEqual([['First delivery', 0, 0, 0, true, []], ['Opening day', 0, 1, 0, false, ['Secret van']]])
    expect(shape(await getRoadmap({ projectId: w.bakery.id }, as(w.owner)))).toEqual([
      ['Opening day', 3, 6, 0, true, ['Secret van', 'Open the shop', 'Choose the bread']], ['Some day', 0, 0, 0, true, []],
    ])
  })

  it('counts a project that is open to them, and answers one they see nothing of as one that does not exist', async () => {
    const w = await world()
    await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'OPEN' } })
    expect(shape(await getRoadmap(undefined, as(w.outsider)))[0]).toEqual(['Opening day', 3, 5, 2, true, ['Open the shop', 'Choose the bread']])
    for (const read of [getRoadmap, getReleasedMilestones]) {
      const missing = await refusal(read({ projectId: 'no-such-project' }, as(w.outsider)))
      expect(missing).toEqual([404, 'Project not found'])
      expect(await refusal(read({ projectId: w.ovens.id }, as(w.outsider)))).toEqual(missing)
    }
  })

  it('leaves out what was put away unfinished, and keeps what was put away once done', async () => {
    const w = await world()
    await prisma.task.updateMany({ where: { id: { in: [w.open.id, w.bread.id] } }, data: { archived: true } })
    const [day] = (await getRoadmap({ projectId: w.bakery.id }, as(w.owner))).sections
    // What was beneath it is there by itself now.
    expect([day!.progress, day!.cards.map(c => c.title)]).toEqual([{ done: 3, total: 4 }, ['Secret oven', 'Fit the kitchen', 'Choose the bread']])
  })

  it('gives the released ones apart, newest first, a page at a time', async () => {
    const w = await world()
    for (let i = 0; i < RELEASED_PAGE + 2; i++) await w.milestone(w.bakery.id, `Release ${i}`, { releasedAt: daysFrom('2026-01-01', i) })
    const roadmap = await getRoadmap(undefined, as(w.baker))
    expect([roadmap.released, roadmap.sections.map(s => s.milestone.name)]).toEqual([RELEASED_PAGE + 2, ['Opening day', 'Some day']])
    const first = await getReleasedMilestones({}, as(w.baker)), rest = await getReleasedMilestones({ skip: RELEASED_PAGE }, as(w.baker))
    expect([first.sections.length, first.more, first.sections[0]!.milestone.name]).toEqual([RELEASED_PAGE, true, `Release ${RELEASED_PAGE + 1}`])
    expect([rest.sections.map(s => s.milestone.name), rest.more]).toEqual([['Release 1', 'Release 0'], false])
    expect((await refusal(getReleasedMilestones({ skip: -1 }, as(w.baker))))?.[0]).toBe(400)
  })
})

describe('the flow @AS7 @SC-2432', () => {
  it("says what each card waits on: another card, a task elsewhere, or how many they can't see", async () => {
    const w = await world()
    const spare = await w.task(w.bakery.id, 'Order flour')
    let blocks = 0
    const block = (taskId: string, blockedById: string) => prisma.taskBlock.create({ data: { taskId, blockedById, createdAt: daysFrom('2026-01-01', ++blocks) } })
    // On something beneath the other card, on one elsewhere, on two in projects the baker can't see, and on its own subtask.
    await block(w.bread.id, w.kitchen.id)
    await block(w.bread.id, spare.id)
    await block(w.bread.id, w.van.id)
    await block(w.bread.id, w.oven.id)
    await block(w.open.id, w.kitchen.id)
    const waits = async (who: { id: string }) => {
      const { sections } = await getRoadmap({ flow: true, projectId: w.bakery.id }, as(who))
      return Object.fromEntries(sections.flatMap(s => s.cards.map(c => [c.title, c.waitsOn])))
    }
    const flour = { id: spare.id, key: `BAKE-${spare.number}`, title: 'Order flour', state: 'TODO', milestone: null }
    expect(await waits(w.baker)).toEqual({ 'Open the shop': { cards: [], elsewhere: [], unseen: 0 }, 'Choose the bread': { cards: [w.open.id], elsewhere: [flour], unseen: 2 } })
    expect((await waits(w.owner))['Choose the bread']).toMatchObject({ cards: [w.open.id], elsewhere: [flour, { title: 'Secret van', milestone: 'First delivery' }], unseen: 0 })
    expect((await getRoadmap(undefined, as(w.baker))).sections[0]!.cards[0]).not.toHaveProperty('waitsOn')
  })
})
