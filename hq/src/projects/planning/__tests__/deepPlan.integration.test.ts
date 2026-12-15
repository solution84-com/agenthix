/** A large plan is read while nobody else waits: what one costs grows with how many tasks it has, and not with how they are nested (roadmap.md RD2a). */
import { expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { LINKS_LISTED } from '../flow'
import { getMilestoneElsewhere } from '../milestoneElsewhere'
import { milestoneAddress } from '../milestoneAddress'
import { getMilestoneByKey } from '../milestoneReads'
import { getProjectOverview } from '../overviewRead'
import { getRoadmap } from '../roadmapRead'
import { getTimelineRows } from '../timelineRows'
import { as, planWorld } from './planWorld'

/** The best of three, so a busy machine is not what is measured. */
async function quickest<T>(read: () => Promise<T>): Promise<{ ms: number; answer: T }> {
  let ms = Infinity, answer!: T
  for (let n = 0; n < 3; n++) {
    const start = performance.now()
    answer = await read()
    ms = Math.min(ms, performance.now() - start)
  }
  return { ms: Math.round(ms), answer }
}

/** So many epics, the first due for `milestoneId`, each under the one `under` names. Every third is of the second project, where one is given. */
async function epics(w: Awaited<ReturnType<typeof planWorld>>, count: number, under: (n: number) => number, projectIds: string[], milestoneId: string | null, from: number) {
  const types = new Map<string, string>()
  for (const projectId of projectIds) {
    types.set(projectId, (await prisma.taskType.upsert({ where: { projectId_name: { projectId, name: 'Epic' } }, create: { projectId, name: 'Epic', kind: 'EPIC' }, update: {} })).id)
  }
  const id = (n: number) => `${w.bakery.id}-${from + n}`
  await prisma.task.createMany({
    data: Array.from({ length: count }, (_, n) => {
      const projectId = projectIds[n % 3 === 2 ? projectIds.length - 1 : 0]!
      return {
        id: id(n), projectId, typeId: types.get(projectId)!, number: from + n, title: `Epic ${n}`, state: 'TODO' as const, onBehalfOfUserId: w.owner.id, planFinish: new Date('2027-05-09'),
        ...(n === 0 ? { milestoneId } : { parentId: id(under(n)) }),
      }
    }),
  })
  return id
}

/** Three such plans: on a milestone, with another project's tasks among them; on none; and on a milestone the baker can't open. */
async function plans(count: number, under: (n: number) => number) {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day'), theirs = await w.milestone(w.ovens.id, 'Their day')
  const tops = [await epics(w, count, under, [w.bakery.id, w.ovens.id], day.id, 10_000), await epics(w, count, under, [w.bakery.id], null, 20_000), await epics(w, count, under, [w.bakery.id], theirs.id, 30_000)].map(id => id(0))
  const me = as(w.baker)
  const roadmap = () => getRoadmap({ flow: true }, me)
  return {
    reads: {
      roadmap, page: () => getMilestoneByKey({ milestoneKey: `BAKE-${day.number}` }, me), overview: () => getProjectOverview({ projectId: w.bakery.id }, me), none: () => getRoadmap({ from: ['BAKE'] }, me),
      everything: () => getRoadmap({ flow: true }, as(w.owner)), elsewhere: () => getMilestoneElsewhere({ address: milestoneAddress(theirs.id) }, me),
      dates: () => getRoadmap({ dates: true }, me), under: () => getTimelineRows({ taskId: tops[0]! }, me),
    },
    /** Each plan is one card, the top of it, over all the rest. */
    cards: async () => (await roadmap()).groups.flatMap(g => [...g.sections.flatMap(s => s.cards), ...(g.none?.cards ?? [])]).map(c => [c.id, c.progress?.total]).sort(),
    expected: tops.map(id => [id, count - 1]).sort(),
  }
}

it('reads 2,000 tasks on one milestone, as many levels as there may be, in well under a second @SC-2472', async () => {
  // Three beneath each fill seven levels with 1,093 of them, and begin the eighth.
  const levels = (n: number): number => (n === 0 ? 1 : 1 + levels(Math.floor((n - 1) / 3)))
  expect(levels(1999)).toBe(8)
  const w = await plans(2000, n => Math.floor((n - 1) / 3))
  for (const [name, read] of Object.entries(w.reads)) expect((await quickest<unknown>(read)).ms, name).toBeLessThan(500)
  expect(await w.cards()).toEqual(w.expected)
}, 120_000)

it('still ends, with the same figures, on rows deeper than any change here makes @SC-2472', async () => {
  const w = await plans(1500, n => n - 1)
  for (const read of Object.values(w.reads)) await read()
  expect(await w.cards()).toEqual(w.expected)
}, 120_000)

it('sends the first few of many links between two cards, and how many there are @SC-2432', async () => {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day'), later = await w.milestone(w.bakery.id, 'Later')
  const [shop, bread, far] = [await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id }), await w.epic(w.bakery.id, 'Bread', { milestoneId: day.id }), await w.epic(w.bakery.id, 'Far', { milestoneId: later.id })]
  const under = async (parentId: string, from: number) => {
    await prisma.task.createMany({ data: Array.from({ length: 100 }, (_, n) => ({ id: `${parentId}-${n}`, projectId: w.bakery.id, number: from + n, title: `Step ${n}`, state: 'TODO' as const, onBehalfOfUserId: w.owner.id, parentId })) })
    return Array.from({ length: 100 }, (_, n) => `${parentId}-${n}`)
  }
  const [mine, beside, away] = [await under(shop.id, 1000), await under(bread.id, 2000), await under(far.id, 3000)]
  await prisma.taskBlock.createMany({ data: mine.flatMap(taskId => [...beside, ...away].map(blockedById => ({ taskId, blockedById }))) })
  const { ms, answer } = await quickest(() => getRoadmap({ groupBy: 'date', flow: true }, as(w.baker)))
  const { flow } = answer.groups[0]!.sections.flatMap(s => s.cards).find(c => c.id === shop.id)!
  expect([flow!.cards, flow!.elsewhere].map(([to]) => [to!.id, to!.links.length, to!.count])).toEqual([[bread.id, LINKS_LISTED, 10_000], [far.id, LINKS_LISTED, 10_000]])
  expect(JSON.stringify(answer).length).toBeLessThan(30_000)
  expect(ms).toBeLessThan(1000)
}, 120_000)
