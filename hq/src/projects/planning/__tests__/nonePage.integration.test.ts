/** What has no milestone, read a page at a time (roadmap.md RD4a): the same tasks, order and numbers as the whole plan gives, and only the page's rows. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({ rows: 0 }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  const counted = prisma.$extends({ query: { $allOperations: async ({ args, query }) => {
    const answer: unknown = await query(args)
    read.rows += Array.isArray(answer) ? answer.length : 1
    return answer
  } } })
  return { ...actual, prisma: counted }
})

import { prisma } from '../../../test/db'
import { createProject, joinProjectAs } from '../../../test/factories'
import { getNoMilestoneTasks } from '../noMilestoneRead'
import { cardsOfNone, totalUngrouped, ungroupedTops, ungroupedTopsByDate } from '../nonePage'
import { readPlanOf, readPlanOfNone } from '../planRead'
import { milestoneTotal, type Sees } from '../progress'
import { getRoadmapWork } from '../roadmapWork'
import { datedIn, topsOf } from '../rowDates'
import { inNone, inOrder } from '../sections'
import { getTimelineRows, ROWS_PAGE } from '../timelineRows'
import { as, planWorld, type PlanWorld } from './planWorld'

let w: PlanWorld
beforeEach(async () => { w = await planWorld() })

/** The same choices each run, for one seed. */
function dice(seed: number) {
  let at = seed
  return (sides: number) => { at = (at * 1103515245 + 12345) % 2147483648; return Math.floor((at / 2147483648) * sides) }
}

/** A plan of every kind of place a task may stand: under one another across projects, some due, operational, put away or done. */
async function mixed(seed: number) {
  const roll = dice(seed), projects = [w.bakery, w.ovens, w.vans]
  const milestones = await Promise.all(projects.map(p => w.milestone(p.id, 'A day')))
  const kinds = [w.epic, w.initiative, w.contract, w.task, w.task, w.task]
  const made: string[] = []
  for (let n = 0; n < 90; n++) {
    const due = roll(12)
    const day = () => new Date(Date.UTC(2027, 0, 1 + roll(9)))
    const { id } = await kinds[roll(kinds.length)]!(projects[roll(3)]!.id, `Task ${n}`, {
      parentId: made.length > 0 && roll(3) > 0 ? made[roll(made.length)] : null,
      ...(due === 0 ? { milestoneId: milestones[roll(3)]!.id } : due === 1 ? { operationalSince: new Date() } : {}),
      archived: roll(6) === 0, state: roll(4) === 0 ? 'DONE' : 'TODO', rank: roll(3) === 0 ? null : ['a', 'B', 'b', 'Z', '0'][roll(5)]!,
      ...(roll(3) === 0 ? { planStart: day() } : {}), ...(roll(3) === 0 ? { planFinish: day() } : {}),
    })
    made.push(id)
  }
}

describe('a page of what has no milestone @SC-2601 @SC-2474', () => {
  it('has the tasks, the order and the numbers that the whole plan gives, whoever’s projects they are', async () => {
    const seen = { listed: 0, cards: 0, byWhatIsBeneath: 0 }
    for (const seed of [1, 2, 3, 4]) {
      await mixed(seed)
      const all: Sees = new Set([w.bakery.id, w.ovens.id, w.vans.id])
      const looks: [Sees, Sees][] = [[all, all], [new Set([w.bakery.id]), all], [new Set([w.bakery.id]), new Set([w.bakery.id])], [new Set([w.ovens.id, w.vans.id]), all], [new Set(), all]]
      for (const [whose, sees] of looks) {
        const above = await readPlanOfNone([...whose]), { cards, ungrouped } = inNone(above, whose)
        const tops = topsOf(ungrouped).sort(inOrder()).map(t => t.id)
        const whole = await readPlanOf(tops), dated = datedIn(whole, sees)
        const byDate = tops.map(id => whole.tasks.get(id)!).sort(dated.byDate).map(t => t.id)
        expect((await ungroupedTops(whose, 1000)).tasks.map(t => t.id)).toEqual(tops)
        expect(await cardsOfNone(whose)).toEqual(cards.map(t => t.id))
        expect(await totalUngrouped(whose)).toEqual(milestoneTotal(above, ungrouped))
        const pages: string[] = []
        for (let skip = 0; skip < tops.length; skip += 7) {
          const { tasks, count } = await ungroupedTopsByDate(whose, sees, skip, 7)
          expect(count).toBe(tops.length)
          pages.push(...tasks.map(t => t.id))
        }
        expect(pages).toEqual(byDate)
        expect(await ungroupedTopsByDate(whose, sees, Number.MAX_SAFE_INTEGER, 7)).toEqual({ tasks: [], count: 0 })
        seen.listed += tops.length
        seen.cards += cards.length
        seen.byWhatIsBeneath += tops.filter((id) => { const t = whole.tasks.get(id)!; return !t.start && !t.due && dated.dates(t).beneath }).length
      }
    }
    // So that it is not one empty list after another.
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(10)
  }, 60_000)

  it('ends where tasks were written by hand to be under one another', async () => {
    const one = await w.task(w.bakery.id, 'One'), two = await w.task(w.bakery.id, 'Two', { parentId: one.id })
    await prisma.task.update({ where: { id: one.id }, data: { parentId: two.id } })
    expect(await getNoMilestoneTasks({}, as(w.owner))).toMatchObject({ ungrouped: [], left: 0, ungroupedTasks: { total: 2 } })
    expect(await getTimelineRows({ none: true }, as(w.owner))).toEqual({ rows: [], left: 0, unseen: 0 })
  })

  it('reads the page’s rows and not the list’s, however many there are', async () => {
    await prisma.task.createMany({ data: Array.from({ length: 1500 }, (_, n) => ({ projectId: w.bakery.id, number: 1000 + n, title: `Loose ${n}`, state: 'TODO' as const, onBehalfOfUserId: w.owner.id })) })
    const rowsOf = async (ask: () => Promise<unknown>) => { read.rows = 0; await ask(); return read.rows }
    // Each listed task is read as its place in the list, in the plan and as a card.
    expect(await rowsOf(async () => expect(await getTimelineRows({ none: true, skip: 200 }, as(w.owner))).toMatchObject({ left: 1100 }))).toBeLessThan(4 * ROWS_PAGE)
    expect(await rowsOf(async () => expect(await getNoMilestoneTasks({}, as(w.owner))).toMatchObject({ left: 1400, ungroupedTasks: { total: 1500 } }))).toBeLessThan(4 * 100)
  })
})

describe('the start times of one project’s timeline @SC-2476', () => {
  it('are those a chart can reach, with the days all of them cover', async () => {
    const at = (days: number) => new Date(Date.now() + days * 86_400_000)
    const near = await w.task(w.bakery.id, 'Soon', { scheduleNextDueAt: at(3) })
    const first = at(-3000), last = at(9000)
    await w.task(w.bakery.id, 'Long gone', { scheduleNextDueAt: first })
    await w.task(w.bakery.id, 'Far off', { scheduleNextDueAt: last })
    await w.task(w.bakery.id, 'Put away', { scheduleNextDueAt: at(20_000), archived: true })
    const other = await createProject({ name: 'Other', key: 'OTHER' })
    await joinProjectAs(other.id, w.owner.id)
    await w.task(other.id, 'Elsewhere', { scheduleNextDueAt: at(20_000) })
    const work = await getRoadmapWork({ projectId: w.bakery.id }, as(w.owner))
    expect(work.starts.map(s => s.taskId)).toEqual([near.id])
    expect(work.startsCover).toEqual({ from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) })
    expect(await getRoadmapWork({ projectId: w.ovens.id }, as(w.owner))).toMatchObject({ starts: [], startsCover: null })
    // Who plans and doesn't see the work is told of no start, near or far.
    expect(await getRoadmapWork({ projectId: w.bakery.id }, as(w.baker))).toMatchObject({ starts: [], startsCover: null })
  })
})
