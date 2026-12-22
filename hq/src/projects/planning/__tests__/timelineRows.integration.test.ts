/** The roadmap over dates (roadmap.md RD19 to RD19e): each card's days, what is read when a row is opened, and one project's sprints and work. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../../test/db'
import { joinProjectAs } from '../../../test/factories'
import { addRun, listRunsPage, makeSiteUnreachable } from '../../../test/fakes/siteRuntimeStore'
import { milestoneAddress } from '../milestoneAddress'
import { getReleasedMilestones, getRoadmap } from '../roadmapRead'
import { getRoadmapWork } from '../roadmapWork'
import { getTimelineRows, ROWS_PAGE } from '../timelineRows'
import { as, planWorld, type PlanWorld } from './planWorld'

const on = (iso: string) => new Date(`${iso}T00:00:00Z`)
let w: PlanWorld
beforeEach(async () => { w = await planWorld() })

const cardsOf = async (who: { id: string }, args: object = {}) =>
  (await getRoadmap({ dates: true, ...args }, as(who))).groups.flatMap(g => [...g.sections.flatMap(s => s.cards), ...(g.none?.cards ?? [])])
const titles = (rows: readonly { title: string }[]) => rows.map(r => r.title)

describe('when a card is @SC-2474', () => {
  it('its own start beside its due date, and the first and last day of everything beneath it, at every level', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id, planFinish: on('2027-04-20') })
    const oven = await w.task(w.bakery.id, 'Oven', { parentId: shop.id })
    await w.task(w.bakery.id, 'Gas', { parentId: oven.id, planStart: on('2027-03-01'), planFinish: on('2027-03-09') })
    await w.task(w.bakery.id, 'Bricks', { parentId: oven.id, planFinish: on('2027-04-02') })
    await w.epic(w.bakery.id, 'Signs', { milestoneId: day.id, planStart: on('2027-04-10') })
    const [first, second] = await cardsOf(w.baker)
    expect(first).toMatchObject({ title: 'Signs', due: null, dates: { start: '2027-04-10', beneath: null } })
    expect(second).toMatchObject({ title: 'Shop', due: '2027-04-20', dates: { start: null, beneath: { from: '2027-03-01', to: '2027-04-02' } } })
    expect((await getRoadmap({ dates: true }, as(w.baker))).covers).toEqual({ from: '2027-03-01', to: '2027-05-01' })
    // Only where it is asked for.
    const cards = await getRoadmap({}, as(w.baker))
    expect(JSON.stringify(cards)).not.toMatch(/"dates"|"covers"/)
  })

  it('counts an archived task once done, and not one put away unfinished, as every figure does', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id })
    await w.task(w.bakery.id, 'Done', { parentId: shop.id, state: 'DONE', archived: true, planFinish: on('2027-02-01') })
    await w.task(w.bakery.id, 'Given up', { parentId: shop.id, archived: true, planFinish: on('2027-01-01') })
    expect((await cardsOf(w.baker))[0]!.dates!.beneath).toEqual({ from: '2027-02-01', to: '2027-02-01' })
    expect(titles((await getTimelineRows({ taskId: shop.id }, as(w.baker))).rows)).toEqual(['Done'])
  })

  it('stands by its first day, its own before its subtasks’, and last where it has none', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day')
    await w.epic(w.bakery.id, 'Undated', { milestoneId: day.id })
    const late = await w.epic(w.bakery.id, 'Own date', { milestoneId: day.id, planFinish: on('2027-04-01') })
    await w.task(w.bakery.id, 'Early', { parentId: late.id, planFinish: on('2027-01-01') })
    const spread = await w.epic(w.bakery.id, 'By what is under it', { milestoneId: day.id })
    await w.task(w.bakery.id, 'Soon', { parentId: spread.id, planFinish: on('2027-03-01') })
    expect(titles(await cardsOf(w.baker))).toEqual(['By what is under it', 'Own date', 'Undated'])
  })
})

describe('what a person is told of a day they can’t see @AS7 @SC-2475', () => {
  it('nothing: every answer is the same wherever it falls, and whether there is one', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), theirs = await w.milestone(w.ovens.id, 'Their day')
    const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id })
    const bread = await w.task(w.bakery.id, 'Bread', { parentId: shop.id, planFinish: on('2027-03-01') })
    const hidden = await w.task(w.ovens.id, 'Secret oven', { parentId: shop.id })
    await w.task(w.ovens.id, 'Secret brick', { parentId: hidden.id })
    const lower = await w.task(w.ovens.id, 'Secret flour', { parentId: bread.id })
    const beside = await w.task(w.ovens.id, 'Secret sign', { milestoneId: day.id }), mine = await w.task(w.bakery.id, 'Mine there', { milestoneId: theirs.id })
    const loose = await w.task(w.bakery.id, 'Loose'), underLoose = await w.task(w.ovens.id, 'Secret screw', { parentId: loose.id })
    const me = as(w.baker)
    const reads = () => Promise.all([
      getRoadmap({ dates: true }, me), getRoadmap({ dates: true, groupBy: 'date' }, me), getRoadmap({ dates: true, projectId: w.bakery.id }, me), getReleasedMilestones({ dates: true }, me),
      getTimelineRows({ taskId: shop.id }, me), getTimelineRows({ taskId: bread.id }, me), getTimelineRows({ milestone: day.id }, me), getTimelineRows({ milestone: milestoneAddress(theirs.id) }, me), getTimelineRows({ none: true }, me),
    ]).then(answers => JSON.stringify(answers))
    const before = await reads()
    expect(before).toContain(mine.id)
    for (const planFinish of [on('2026-01-01'), on('2027-02-20')]) {
      await prisma.task.updateMany({ where: { id: { in: [hidden.id, lower.id, beside.id, underLoose.id] } }, data: { planStart: on('2025-12-30'), planFinish } })
      expect(await reads()).toBe(before)
    }
    expect(before).not.toMatch(/Secret|OVEN/)
  })
})

describe('a row that is opened @SC-2474', () => {
  it('has its subtasks of every project the person sees, by date, each with its own days; and how many they can’t see in none of them', async () => {
    const shop = await w.epic(w.bakery.id, 'Shop')
    const bread = await w.task(w.bakery.id, 'Bread', { parentId: shop.id, planFinish: on('2027-03-02') })
    const oven = await w.task(w.ovens.id, 'Oven', { parentId: shop.id, planFinish: on('2027-03-01') })
    await w.task(w.ovens.id, 'Brick', { parentId: oven.id, planFinish: on('2027-02-01') })
    await w.task(w.ovens.id, 'Flour', { parentId: bread.id })
    const all = await getTimelineRows({ taskId: shop.id }, as(w.owner))
    expect(all).toMatchObject({ left: 0, unseen: 0, rows: [{ title: 'Oven', progress: { total: 1 }, dates: { beneath: { from: '2027-02-01', to: '2027-02-01' } } }, { title: 'Bread' }] })
    // The oven and its brick; the flour is in the bread's own number.
    expect(await getTimelineRows({ taskId: shop.id }, as(w.baker))).toMatchObject({ unseen: 2, rows: [{ title: 'Bread', progress: { done: 0, total: 1 } }] })
    expect(await getTimelineRows({ taskId: bread.id }, as(w.baker))).toEqual({ rows: [], left: 0, unseen: 1 })
  })

  it('Ungrouped tasks has those of the milestone in no card, the topmost of them, and under No milestone too', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id })
    await w.task(w.bakery.id, 'In the shop', { parentId: shop.id })
    const sign = await w.task(w.bakery.id, 'Sign', { milestoneId: day.id })
    await w.task(w.bakery.id, 'Paint', { parentId: sign.id })
    const idea = await w.task(w.bakery.id, 'Idea'), big = await w.epic(w.bakery.id, 'Some day')
    await w.task(w.bakery.id, 'In some day', { parentId: big.id })
    await w.task(w.bakery.id, 'Half of it', { parentId: idea.id })
    const [group] = (await getRoadmap({ dates: true, projectId: w.bakery.id }, as(w.baker))).groups.filter(g => g.none)
    expect(group!.none).toMatchObject({ cards: [{ title: 'Some day' }], ungrouped: { total: 2, done: 0 } })
    expect(titles((await getTimelineRows({ milestone: day.id }, as(w.baker))).rows)).toEqual(['Sign'])
    for (const look of [{}, { projectId: w.bakery.id }, { from: ['BAKE'] }]) expect(titles((await getTimelineRows({ none: true, ...look }, as(w.baker))).rows)).toEqual(['Idea'])
    expect((await getTimelineRows({ none: true, from: ['OVEN'] }, as(w.baker))).rows).toEqual([])
  })

  it('gives a project with no epic and no milestone its tasks', async () => {
    await w.task(w.bakery.id, 'Only a task')
    const roadmap = (args: object) => getRoadmap({ projectId: w.bakery.id, ...args }, as(w.baker))
    for (const view of [{}, { flow: true }, { dates: true }]) expect((await roadmap(view)).groups).toMatchObject([{ kind: 'none', none: { cards: [], ungrouped: { total: 1 } } }])
  })

  it('is read 200 at a time, none of them twice', async () => {
    const shop = await w.epic(w.bakery.id, 'Shop')
    await prisma.task.createMany({ data: Array.from({ length: 250 }, (_, n) => ({ projectId: w.bakery.id, number: 1000 + n, title: `Step ${n}`, state: 'TODO' as const, onBehalfOfUserId: w.owner.id, parentId: shop.id, planFinish: n % 3 === 0 ? null : on('2027-03-01') })) })
    const first = await getTimelineRows({ taskId: shop.id }, as(w.baker)), rest = await getTimelineRows({ taskId: shop.id, skip: ROWS_PAGE }, as(w.baker))
    expect([first.rows.length, first.left, rest.rows.length, rest.left]).toEqual([200, 50, 50, 0])
    expect(new Set([...first.rows, ...rest.rows].map(r => r.id)).size).toBe(250)
    for (const skip of [-1, 0.5, 1e300]) await expect(getTimelineRows({ taskId: shop.id, skip }, as(w.baker))).rejects.toMatchObject({ statusCode: 400 })
    await expect(getTimelineRows(undefined, as(w.baker))).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('one project’s sprints, start times and work @AS3 @SC-2476', () => {
  async function worked() {
    const task = await w.task(w.bakery.id, 'Bake', { runCount: 1, scheduleNextDueAt: new Date('2031-01-02T09:00:00Z') })
    await prisma.sprint.create({ data: { projectId: w.bakery.id, number: 1, startDate: on('2027-01-04'), finishDate: on('2027-01-17') } })
    const { siteId } = await prisma.executionSite.findFirstOrThrow({ where: { id: w.bakery.executionSiteId! } })
    const at = new Date(Date.now() - 86_400_000).toISOString()
    for (const [id, taskId] of [['mine', task.id], ['another', 'another-projects-task']]) addRun(siteId, { id, taskId, status: 'COMPLETED', startedAt: at, endedAt: at, createdAt: at } as never)
    return { task, siteId }
  }

  it('are there for a Member; a Viewer and a Planner have the sprints alone, and no site is asked', async () => {
    const { task, siteId } = await worked()
    expect(await getRoadmapWork({ projectId: w.bakery.id }, as(w.owner))).toMatchObject({
      sprints: [{ number: 1 }], starts: [{ taskId: task.id, startAt: new Date('2031-01-02T09:00:00Z') }], runs: { unavailable: null, slices: [{ runId: 'mine', taskId: task.id }] },
    })
    expect(listRunsPage).toHaveBeenCalledWith(siteId, expect.objectContaining({ taskIds: [task.id] }))
    vi.mocked(listRunsPage).mockClear()
    await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
    for (const who of [w.baker, w.outsider]) expect(await getRoadmapWork({ projectId: w.bakery.id }, as(who))).toEqual({ sprints: [expect.objectContaining({ number: 1 })], starts: [], startsCover: null, runs: { slices: [], unavailable: null } })
    expect(listRunsPage).not.toHaveBeenCalled()
  })

  it('say that the site could not be asked, and nothing of a project that isn’t theirs', async () => {
    const { siteId } = await worked()
    makeSiteUnreachable(siteId)
    expect((await getRoadmapWork({ projectId: w.bakery.id }, as(w.owner))).runs).toEqual({ slices: [], unavailable: expect.any(String) })
    const refused = { statusCode: 404, message: 'Project not found' }
    await expect(getRoadmapWork({ projectId: w.bakery.id }, as(w.outsider))).rejects.toMatchObject(refused)
    await expect(getRoadmapWork({ projectId: 'none' }, as(w.outsider))).rejects.toMatchObject(refused)
  })
})
