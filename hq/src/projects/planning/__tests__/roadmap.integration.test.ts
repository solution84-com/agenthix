/** The roadmap's read, for every project a person sees and for one: its groups, cards and counts (RD2 to RD5; access.md A14). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { joinProjectAs } from '../../../test/factories'
import { milestoneAddress } from '../milestoneAddress'
import { getReleasedMilestones, getRoadmap, RELEASED_PAGE, type RoadmapArgs } from '../roadmapRead'
import type { RoadmapGroup, RoadmapSection } from '../roadmapTypes'
import { as, daysFrom, planWorld, refusal } from './planWorld'

/** Opening day holds the epic Open the shop > (kitchen, secret oven > brick), and bread, which is in no epic. First delivery holds the epic van. */
async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day'), delivery = await w.milestone(w.vans.id, 'First delivery', { date: new Date('2027-04-01') })
  const some = await w.milestone(w.bakery.id, 'Some day', { date: null })
  const open = await w.epic(w.bakery.id, 'Open the shop', { milestoneId: day.id, planFinish: new Date('2027-04-20') })
  const kitchen = await w.task(w.bakery.id, 'Fit the kitchen', { parentId: open.id, state: 'DONE' })
  const oven = await w.task(w.ovens.id, 'Secret oven', { parentId: open.id, planFinish: new Date('2027-05-03') })
  const brick = await w.task(w.ovens.id, 'Secret brick', { parentId: oven.id, state: 'DONE' })
  const bread = await w.task(w.bakery.id, 'Choose the bread', { milestoneId: day.id, state: 'DONE' })
  const van = await w.epic(w.vans.id, 'Secret van', { milestoneId: delivery.id, planFinish: new Date('2027-03-01') })
  return { ...w, day, delivery, some, open, kitchen, oven, brick, bread, van }
}
const read = async (args: Parameters<typeof getRoadmap>[0], who: { id: string }) => getRoadmap(args, as(who))
const every = (groups: RoadmapGroup[]): RoadmapSection[] => groups.flatMap(g => g.sections)
const byDate = async (who: { id: string }, args: RoadmapArgs = {}) => every((await read({ ...args, groupBy: 'date' }, who)).groups)
/** Done, total, out of sight, the cards, then how many tasks are in none. */
const shape = (sections: RoadmapSection[]) => sections.map(s => [s.milestone.name, s.total.done, s.total.total, s.unseen, s.cards.map(c => c.title), s.ungrouped.total])
const titles = (g: RoadmapGroup) => [g.kind, g.project?.key, g.sections.map(s => s.milestone.name), g.none?.cards.map(c => c.title)]

describe('the roadmap @AS7 @SC-2430 @SC-2431', () => {
  it('has every milestone of the projects a person sees, next first and undated last, each with a card for each big thing', async () => {
    const w = await world()
    expect(shape(await byDate(w.owner))).toEqual([
      ['First delivery', 0, 1, 0, ['Secret van'], 0], ['Opening day', 3, 5, 0, ['Open the shop'], 1], ['Some day', 0, 0, 0, [], 0],
    ])
    const baker = await read({ groupBy: 'date' }, w.baker), sections = every(baker.groups)
    expect(shape(sections)).toEqual([['Opening day', 3, 5, 2, ['Open the shop'], 1], ['Some day', 0, 0, 0, [], 0]])
    expect(sections[0]).toMatchObject({
      total: { atRisk: 1 }, split: null, ungrouped: { done: 1, total: 1, atRisk: 0 }, hidden: 0, milestone: { id: w.day.id, key: `BAKE-${w.day.number}`, date: '2027-05-01', project: { name: 'Bakery' } },
      cards: [{ key: `BAKE-${w.open.number}`, status: 'To do', due: '2027-04-20', progress: { done: 2, total: 3 }, atRisk: "A subtask you can't see is due after Opening day" }],
    })
    for (const hidden of ['Secret', 'OVEN', 'VAN', 'First delivery', w.oven.id, w.brick.id, w.van.id, w.delivery.id]) expect(JSON.stringify(baker)).not.toContain(hidden)
    expect(await read(undefined, w.outsider)).toEqual({ groups: [], released: 0, options: { statuses: [], agents: [], products: [], from: null } })
  })

  it("shows a milestone they can't open by name and date, with the same total as everyone, and nothing of the rest", async () => {
    const w = await world()
    await joinProjectAs(w.ovens.id, w.outsider.id, 'VIEWER')
    const seen = await read(undefined, w.outsider)
    expect(seen.groups.map(titles)).toEqual([['unseen', undefined, ['Opening day'], undefined]])
    const [day] = every(seen.groups)
    expect(shape([day!])).toEqual([['Opening day', 3, 5, 3, [], 2]])
    expect(day!.milestone).toEqual({ name: 'Opening day', date: '2027-05-01', released: false, address: milestoneAddress(w.day.id) })
    const one = await read({ projectId: w.ovens.id }, w.outsider)
    expect(one.groups).toEqual([{ kind: 'others', none: null, sections: [{ ...day, split: { here: { done: 1, total: 2 }, others: { done: 2, total: 3 } } }] }])
    expect(one.options.from).toEqual([expect.objectContaining({ key: 'OVEN' })])
    await prisma.milestone.update({ where: { id: w.day.id }, data: { releasedAt: new Date('2027-05-09T10:00:00Z') } })
    // That it is released, and not when.
    expect((await getReleasedMilestones({}, as(w.outsider))).sections[0]!.milestone).toEqual({ name: 'Opening day', date: '2027-05-01', released: true, address: milestoneAddress(w.day.id) })
    for (const hidden of ['Bakery', 'BAKE', 'Open the shop', w.day.id, w.bakery.id, w.open.id]) expect(JSON.stringify([seen, one])).not.toContain(hidden)
  })

  it("for one project: its own milestones, then the others its tasks are in with its own tasks alone, then its own with none", async () => {
    const w = await world()
    await prisma.task.update({ where: { id: w.van.id }, data: { milestoneId: w.day.id } })
    await w.epic(w.vans.id, 'Paint the vans')
    await w.epic(w.bakery.id, 'Second shop')
    const vans = await read({ projectId: w.vans.id }, w.owner)
    expect(vans.groups.map(titles)).toEqual([['own', undefined, ['First delivery'], undefined], ['others', undefined, ['Opening day'], undefined], ['none', undefined, [], ['Paint the vans']]])
    expect(every(vans.groups).map(s => [s.total.total, s.split, s.cards.map(c => c.title), s.ungrouped.total])).toEqual([
      [0, { here: null, others: null }, [], 0], [6, { here: { done: 0, total: 1 }, others: { done: 3, total: 5 } }, ['Secret van'], 0],
    ])
    const [day] = every((await read({ projectId: w.bakery.id }, w.owner)).groups)
    expect([day!.split, day!.cards.map(c => c.title)]).toEqual([{ here: { done: 2, total: 3 }, others: { done: 1, total: 3 } }, ['Secret van', 'Open the shop']])
  })

  it('counts a project that is open to them, and answers one they see nothing of as one that does not exist', async () => {
    const w = await world()
    await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'OPEN' } })
    expect(shape(await byDate(w.outsider))[0]).toEqual(['Opening day', 3, 5, 2, ['Open the shop'], 1])
    for (const ask of [getRoadmap, getReleasedMilestones]) {
      const missing = await refusal(ask({ projectId: 'no-such-project' }, as(w.outsider)))
      expect(missing).toEqual([404, 'Project not found'])
      expect(await refusal(ask({ projectId: w.ovens.id }, as(w.outsider)))).toEqual(missing)
    }
  })

  it('leaves out what was put away unfinished, and keeps what was put away once done', async () => {
    const w = await world()
    await prisma.task.updateMany({ where: { id: { in: [w.open.id, w.bread.id] } }, data: { archived: true } })
    const [day] = every((await read({ projectId: w.bakery.id }, w.owner)).groups)
    // What was beneath it is there by itself now, and in no card.
    expect([day!.total, day!.cards, day!.ungrouped]).toEqual([{ done: 3, total: 4, atRisk: 1 }, [], { done: 3, total: 4, atRisk: 1 }])
  })

  it("lists cards by due date, then those with none in their own project's order, done ones last", async () => {
    const w = await planWorld()
    const m = await w.milestone(w.bakery.id, 'Opening day')
    const put = (projectId: string, title: string, more: object) => w.epic(projectId, title, { milestoneId: m.id, ...more })
    await put(w.vans.id, 'Paint the van', { rank: 'a1' })
    await put(w.bakery.id, 'Third in the list', { rank: 'a9' })
    await put(w.bakery.id, 'Finished', { rank: 'a0', state: 'DONE' })
    await put(w.bakery.id, 'From before the order', {})
    await put(w.bakery.id, 'First in the list', { rank: 'a2' })
    await put(w.vans.id, 'Book the van', { rank: 'a0' })
    await put(w.bakery.id, 'Second in the list', { rank: 'a3' })
    await put(w.bakery.id, 'Due later', { rank: 'a1', planFinish: new Date('2027-04-02') })
    await put(w.vans.id, 'Due first', { rank: 'a8', planFinish: new Date('2027-04-01') })
    const [day] = await byDate(w.owner)
    expect(day!.cards.map(c => c.title)).toEqual([
      'Due first', 'Due later', 'First in the list', 'Second in the list', 'Third in the list', 'From before the order', 'Book the van', 'Paint the van', 'Finished',
    ])
  })

  it('gives the released ones apart, newest first, a page at a time', async () => {
    const w = await world()
    for (let i = 0; i < RELEASED_PAGE + 2; i++) await w.milestone(w.bakery.id, `Release ${i}`, { releasedAt: daysFrom('2026-01-01', i) })
    const roadmap = await read({ groupBy: 'date' }, w.baker)
    expect([roadmap.released, every(roadmap.groups).map(s => s.milestone.name)]).toEqual([RELEASED_PAGE + 2, ['Opening day', 'Some day']])
    const first = await getReleasedMilestones({}, as(w.baker)), rest = await getReleasedMilestones({ skip: RELEASED_PAGE }, as(w.baker))
    expect([first.sections.length, first.more, first.sections[0]!.milestone.name]).toEqual([RELEASED_PAGE, true, `Release ${RELEASED_PAGE + 1}`])
    expect([rest.sections.map(s => s.milestone.name), rest.more]).toEqual([['Release 1', 'Release 0'], false])
    for (const skip of [-1, 1.5, 1e300, Infinity]) expect((await refusal(getReleasedMilestones({ skip }, as(w.baker))))?.[0], String(skip)).toBe(400)
    expect(await getReleasedMilestones({ skip: Number.MAX_SAFE_INTEGER }, as(w.baker))).toEqual({ sections: [], more: false })
    expect((await getReleasedMilestones({ from: ['NOBODY'] }, as(w.baker))).sections).toEqual([])
  })
})

describe('a released milestone out of sight @AS7 @SC-2430', () => {
  it('stands after those in sight, by its own date and not by when it was released, over the pages', async () => {
    const w = await world()
    const names = async (skip = 0) => { const page = await getReleasedMilestones({ skip }, as(w.baker)); return { names: page.sections.map(s => s.milestone.name), more: page.more } }
    for (let i = 0; i < RELEASED_PAGE - 1; i++) await w.milestone(w.bakery.id, `Ours ${i}`, { releasedAt: daysFrom('2026-01-01', 10 * i) })
    // Released between two of ours, and in the other order than their dates.
    for (const [name, date, at] of [['Theirs early', '2026-03-01', 25], ['Theirs late', '2026-04-01', 15], ['Theirs undated', null, 35]] as const) {
      const m = await w.milestone(w.ovens.id, name, { date: date && new Date(date), releasedAt: daysFrom('2026-01-01', at) })
      await w.task(w.bakery.id, `For ${name}`, { milestoneId: m.id })
    }
    const ours = Array.from({ length: RELEASED_PAGE - 1 }, (_, i) => `Ours ${RELEASED_PAGE - 2 - i}`)
    expect(await names()).toEqual({ names: [...ours, 'Theirs late'], more: true })
    expect(await names(RELEASED_PAGE)).toEqual({ names: ['Theirs early', 'Theirs undated'], more: false })
    expect(await names(RELEASED_PAGE + 1)).toEqual({ names: ['Theirs undated'], more: false })
  })
})

describe('which tasks are cards @SC-2430', () => {
  it("is the top epic or initiative on that milestone, by what its type is; a project's own types and every other task are counted", async () => {
    const w = await planWorld()
    const day = await w.milestone(w.bakery.id, 'Opening day'), later = await w.milestone(w.bakery.id, 'Later', { date: new Date('2027-06-01') })
    const big = await w.initiative(w.bakery.id, 'Big', { milestoneId: day.id })
    await w.epic(w.bakery.id, 'Inside it', { parentId: big.id })
    const away = await w.epic(w.bakery.id, 'Inside it, for later', { parentId: big.id, milestoneId: later.id })
    await w.epic(w.bakery.id, 'Back again', { parentId: away.id, milestoneId: day.id })
    const plain = await w.task(w.bakery.id, 'Plain', { milestoneId: day.id, state: 'DONE' })
    await w.epic(w.bakery.id, 'Under a plain one', { parentId: plain.id })
    await w.contract(w.bakery.id, 'A contract', { milestoneId: day.id })
    expect((await byDate(w.baker)).map(s => [s.cards.map(c => c.title), s.ungrouped])).toEqual([
      [['Big', 'Under a plain one'], { done: 1, total: 2, atRisk: 0 }], [['Inside it, for later'], { done: 0, total: 0, atRisk: 0 }],
    ])
  })

  it('under No milestone: those with none of their own or from above, and none of that kind above them with none either', async () => {
    const w = await planWorld()
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const big = await w.initiative(w.bakery.id, 'Big')
    const oven = await w.epic(w.ovens.id, 'Secret oven', { parentId: big.id })
    await w.epic(w.bakery.id, 'In the oven', { parentId: oven.id })
    const plain = await w.task(w.bakery.id, 'Plain')
    await w.epic(w.bakery.id, 'Under a plain one', { parentId: plain.id })
    const due = await w.task(w.bakery.id, 'Due', { milestoneId: day.id })
    await w.epic(w.bakery.id, 'Due from above', { parentId: due.id })
    await w.epic(w.bakery.id, 'Put away', { archived: true, state: 'DONE' })
    await w.epic(w.bakery.id, 'Done', { state: 'DONE' })
    const none = async (who: { id: string }, args: RoadmapArgs = {}) => (await read(args, who)).groups.flatMap(g => (g.none ? [[g.project?.key, g.none.cards.map(c => c.title)]] : []))
    expect(await none(w.owner)).toEqual([['BAKE', ['Big', 'Under a plain one', 'Done']]])
    // In its own project's roadmap what is above it elsewhere isn't looked at.
    expect(await none(w.owner, { projectId: w.ovens.id })).toEqual([[undefined, ['Secret oven']]])
    expect((await read({}, w.owner)).groups.find(g => g.none)!.none!.cards[0]).toMatchObject({ progress: { done: 0, total: 2 } })
    // One under something out of sight is still theirs, inside the nearest they see.
    await joinProjectAs(w.ovens.id, w.outsider.id, 'VIEWER')
    const seen = await read({}, w.outsider)
    expect(seen.groups.map(titles)).toEqual([['project', 'OVEN', [], ['Secret oven']]])
    expect(JSON.stringify(seen)).not.toMatch(/BAKE|Big|In the oven/)
  })

  it('says whether a card has the milestone itself, or takes it from what it is under', async () => {
    const w = await planWorld()
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const plain = await w.task(w.bakery.id, 'Plain', { milestoneId: day.id })
    await w.epic(w.bakery.id, 'From above', { parentId: plain.id })
    await w.epic(w.bakery.id, 'Its own', { milestoneId: day.id })
    expect((await byDate(w.baker))[0]!.cards.map(c => [c.title, c.ownMilestone])).toEqual([['From above', false], ['Its own', true]])
  })
})

describe('by project @SC-2430', () => {
  it("has a group for each project with anything, its own with no milestone last, then those of projects they can't see", async () => {
    const w = await world()
    await joinProjectAs(w.vans.id, w.baker.id, 'VIEWER')
    await w.epic(w.bakery.id, 'Second shop')
    const far = await w.milestone(w.ovens.id, 'Their day')
    await w.epic(w.bakery.id, 'Move the ovens', { milestoneId: far.id })
    const { groups } = await read({ groupBy: 'project' }, w.baker)
    expect(new Set(groups.slice(0, -1).map(g => JSON.stringify(titles(g))))).toEqual(new Set([
      JSON.stringify(['project', 'BAKE', ['Opening day', 'Some day'], ['Second shop']]), JSON.stringify(['project', 'VAN', ['First delivery'], undefined]),
    ]))
    expect(titles(groups.at(-1)!)).toEqual(['unseen', undefined, ['Their day'], undefined])
    expect(JSON.stringify(groups)).not.toMatch(/OVEN|Ovens/)
    expect((await refusal(read({ groupBy: 'space' as never }, w.baker)))?.[0]).toBe(400)
  })
})
