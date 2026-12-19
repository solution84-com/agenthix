/** Operational work: what makes a task so, what it is left out of, and the lane and the page that list it. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { updateTaskPlan } from '../../planOperations'
import { createTask } from '../../taskService'
import { addToMilestone, takeOffMilestone } from '../milestoneOperations'
import { getNoMilestoneTasks } from '../noMilestoneRead'
import type { OperationalLane } from '../operationalLane'
import { getOperationalTasks, type OperationalArgs } from '../operationalRead'
import { getRoadmap, type RoadmapArgs } from '../roadmapRead'
import type { GroupBy } from '../roadmapRead'
import { as, planWorld, refusal, type PlanWorld } from './planWorld'

let w: PlanWorld
beforeEach(async () => { w = await planWorld() })

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY)
const operational = (title: string, days = 1, more: Record<string, unknown> = {}) => w.task(w.bakery.id, title, { operationalSince: ago(days), ...more })
const set = (task: { id: string }, change: { milestoneId?: string | null; operational?: boolean; parentId?: string | null }, who = w.owner) => updateTaskPlan({ taskId: task.id, ...change }, as(who))
const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id }, select: { milestoneId: true, operationalSince: true } })
const roadmap = async (args: RoadmapArgs & { groupBy?: GroupBy } = {}, who = w.owner) => (await getRoadmap(args, as(who))).groups
const lanes = async (args: RoadmapArgs & { groupBy?: GroupBy } = {}, who = w.owner): Promise<OperationalLane[]> => (await roadmap(args, who)).flatMap(g => g.operational ?? [])
const page = async (args: OperationalArgs = {}, who = w.owner) => getOperationalTasks(args, as(who))
const titles = (tasks: { title: string }[]) => tasks.map(t => t.title)

describe('what a task is due for @SC-2603', () => {
  it('is a milestone, operational or neither, and choosing one leaves the others', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), t = await w.task(w.bakery.id, 'Renew the licence', { milestoneId: day.id })
    expect(await set(t, { operational: true })).toMatchObject({ milestone: null, milestoneId: null, operational: 'own' })
    const { operationalSince } = await row(t.id)
    expect(operationalSince).toBeInstanceOf(Date)
    // Asked for again, it has been so since the first time.
    await set(t, { operational: true })
    expect(await row(t.id)).toEqual({ milestoneId: null, operationalSince })
    expect(await set(t, { milestoneId: day.id })).toMatchObject({ milestoneId: day.id, operational: null })
    await set(t, { operational: true })
    expect(await set(t, { milestoneId: null })).toMatchObject({ milestoneId: null, operational: null })
    await set(t, { operational: true })
    expect(await set(t, { operational: false })).toMatchObject({ operational: null })
    expect(await row(t.id)).toEqual({ milestoneId: null, operationalSince: null })
  })

  it('is never two of them: not when asked for both, nor in the database', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), t = await w.task(w.bakery.id, 'Renew the licence')
    expect(await refusal(set(t, { operational: true, milestoneId: day.id }))).toEqual([400, 'A task is due for a milestone or it is operational, never both. Nothing was changed.'])
    await expect(prisma.task.update({ where: { id: t.id }, data: { milestoneId: day.id, operationalSince: new Date() } })).rejects.toThrow('Task_one_due_check')
    expect(await row(t.id)).toEqual({ milestoneId: null, operationalSince: null })
  })

  it('leaves operational as it is when something else of the plan changes', async () => {
    const t = await operational('Renew the licence', 5), before = await row(t.id)
    await updateTaskPlan({ taskId: t.id, planFinish: '2027-02-01' }, as(w.owner))
    expect(await row(t.id)).toEqual(before)
  })

  it('is the nearest above it that has one, and its own wins', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const patch = await operational('Patch'), bug = await w.task(w.bakery.id, 'Bug', { parentId: patch.id }), part = await w.task(w.bakery.id, 'Part', { parentId: bug.id })
    expect(await set(part, {})).toMatchObject({ operational: 'above', milestone: null })
    expect(await set(bug, { milestoneId: day.id })).toMatchObject({ operational: null, milestoneId: day.id })
    expect(await set(part, {})).toMatchObject({ operational: null, milestone: { name: 'Opening day' }, milestoneId: null })
  })

  it('can be operational from the start', async () => {
    const made = await createTask({ title: 'Patch', projectId: w.bakery.id, operational: true, origin: { onBehalfOfUserId: w.owner.id, queuer: { kind: 'person', userId: w.owner.id } } as never })
    expect((await row(made.id)).operationalSince).toBeInstanceOf(Date)
  })

  it('is changed by who plans the task and no one else, and is put on a milestone from that side too', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), t = await operational('Patch')
    expect((await refusal(set(t, { operational: false }, w.outsider)))?.[0]).toBe(404)
    await addToMilestone({ milestoneId: day.id, taskIds: [t.id] }, as(w.baker))
    expect(await row(t.id)).toEqual({ milestoneId: day.id, operationalSince: null })
    await takeOffMilestone({ milestoneId: day.id, taskId: t.id }, as(w.baker))
    expect(await row(t.id)).toEqual({ milestoneId: null, operationalSince: null })
  })

  it('stays on a released milestone, whether the task has it or takes it from above', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day', { releasedAt: new Date() })
    const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id }), oven = await w.task(w.bakery.id, 'Oven', { parentId: shop.id })
    for (const t of [shop, oven]) expect((await refusal(set(t, { operational: true })))?.[0]).toBe(409)
  })

  it('stays on a released milestone where the parent it has already is named too, and leaves with one it is taken from', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id })
    const released = await w.milestone(w.bakery.id, 'First oven', { releasedAt: new Date() })
    const old = await w.epic(w.bakery.id, 'Old shop', { milestoneId: released.id }), oven = await w.task(w.bakery.id, 'Oven', { parentId: old.id })
    expect((await refusal(set(oven, { operational: true, parentId: old.id })))?.[0]).toBe(409)
    expect((await refusal(set(oven, { milestoneId: day.id, parentId: old.id })))?.[0]).toBe(409)
    expect(await row(oven.id)).toEqual({ milestoneId: null, operationalSince: null })
    const gas = await w.task(w.bakery.id, 'Gas', { parentId: shop.id })
    expect(await set(gas, { operational: true, parentId: shop.id })).toMatchObject({ operational: 'own' })
  })

  it('is said in the activity of the task, and of the milestone it left', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), t = await w.task(w.bakery.id, 'Patch', { milestoneId: day.id })
    await set(t, { operational: true })
    await set(t, { operational: true })
    expect((await prisma.taskActivity.findMany({ where: { taskId: t.id } })).map(a => a.detail)).toEqual([{ fields: ['operational', 'milestoneId'] }])
    expect((await prisma.milestoneActivity.findMany({ where: { milestoneId: day.id } })).map(a => a.kind)).toEqual(['TASK_TAKEN_OFF'])
  })
})

describe('what operational work is left out of @SC-2604', () => {
  it('is every milestone’s total and No milestone, its ungrouped tasks and their list, in each view', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const shop = await w.epic(w.bakery.id, 'Shop', { milestoneId: day.id })
    await w.task(w.bakery.id, 'Oven', { parentId: shop.id })
    await operational('Licence', 1, { parentId: shop.id })
    await w.task(w.bakery.id, 'Salt')
    const patch = await operational('Patch')
    await w.task(w.bakery.id, 'Bug', { parentId: patch.id })
    const upkeep = await w.epic(w.bakery.id, 'Upkeep', { operationalSince: ago(1) })
    await w.epic(w.bakery.id, 'Alarms', { parentId: upkeep.id })
    for (const look of [{}, { flow: true }, { dates: true }]) {
      for (const args of [{}, { groupBy: 'date' as const }, { groupBy: 'product' as const }, { projectId: w.bakery.id }]) {
        const groups = await roadmap({ ...look, ...args })
        expect(groups.flatMap(g => g.sections)).toMatchObject([{ total: { total: 2 }, cards: [{ title: 'Shop', progress: { total: 2 } }] }])
        expect(groups.flatMap(g => g.none ?? [])).toMatchObject([{ cards: [], total: { total: 1 }, ungrouped: { total: 1 } }])
      }
    }
    expect(titles((await getNoMilestoneTasks({}, as(w.owner))).ungrouped)).toEqual(['Salt'])
  })
})

describe('the lane @SC-2605', () => {
  it('has at most five rows, in progress first and then the longest operational, and counts them all', async () => {
    for (let n = 1; n <= 7; n++) await operational(`Job ${n}`, n)
    await operational('Under way', 0, { state: 'IN_PROGRESS' })
    await operational('Finished', 30, { state: 'DONE', doneAt: ago(2), archived: true })
    await operational('Given up', 40, { archived: true })
    const [lane] = await lanes()
    expect(titles(lane!.rows)).toEqual(['Under way', 'Job 7', 'Job 6', 'Job 5', 'Job 4'])
    expect(lane).toMatchObject({ open: 8, done: 1 })
    expect(Math.round((Date.now() - lane!.oldest!.getTime()) / DAY)).toBe(7)
  })

  it('has a row for the top of each piece of work, with how far what is beneath it is', async () => {
    const patch = await operational('Patch', 3)
    await operational('Bug', 9, { parentId: patch.id })
    await w.task(w.bakery.id, 'Notes', { parentId: patch.id, state: 'DONE' })
    const old = await operational('Old patch', 20, { state: 'DONE', doneAt: ago(1) })
    await operational('Left over', 2, { parentId: old.id })
    const [lane] = await lanes()
    expect(lane!.rows).toMatchObject([{ title: 'Patch', progress: { done: 1, total: 2 } }, { title: 'Left over', progress: null }])
    expect(lane).toMatchObject({ open: 2, done: 1 })
  })

  it('never hides what is open under something finished, put away or out of sight, and counts it nowhere else', async () => {
    const old = await operational('Old patch', 20, { state: 'DONE', doneAt: ago(1) })
    const bug = await w.task(w.bakery.id, 'Open bug', { parentId: old.id })
    await w.task(w.bakery.id, 'Part of it', { parentId: bug.id })
    await w.task(w.bakery.id, 'Done bug', { parentId: old.id, state: 'DONE', doneAt: ago(1) })
    const dropped = await operational('Dropped', 9, { archived: true })
    await w.task(w.bakery.id, 'Still wanted', { parentId: dropped.id })
    const van = await w.task(w.vans.id, 'Service the van', { operationalSince: ago(5) })
    await w.task(w.bakery.id, 'Lend the van', { parentId: van.id })
    const [lane] = await lanes({ projectId: w.bakery.id }, w.baker)
    expect(lane).toMatchObject({ open: 3, done: 1 })
    expect(lane!.rows).toMatchObject([{ title: 'Open bug', progress: { total: 1 } }, { title: 'Still wanted' }, { title: 'Lend the van' }])
    expect((await roadmap({ projectId: w.bakery.id }, w.baker)).some(g => g.none)).toBe(false)
    expect(titles((await page({ tab: 'done', projectId: w.bakery.id }, w.baker)).tasks)).toEqual(['Old patch'])
  })

  it('is one for each project, or one for all of them by date and by product, and isn’t there where there was never any', async () => {
    await operational('Patch')
    await w.task(w.vans.id, 'Service the van', { operationalSince: ago(2) })
    await w.task(w.ovens.id, 'Clean')
    expect((await roadmap({ groupBy: 'project' })).map(g => [g.project?.key, g.operational?.open]).sort()).toEqual([['BAKE', 1], ['OVEN', undefined], ['VAN', 1]])
    expect((await roadmap({ groupBy: 'date' })).map(g => [g.kind, g.operational?.open])).toEqual([['all', 2]])
    expect((await roadmap({ groupBy: 'product' })).map(g => [g.kind, g.operational?.open])).toEqual([['noProduct', undefined], ['operational', 2]])
    expect((await roadmap({ projectId: w.bakery.id })).map(g => [g.kind, g.operational?.open])).toEqual([['operational', 1]])
  })

  it('is of the projects chosen, is left out when asked, and isn’t changed by what chooses cards', async () => {
    await operational('Patch')
    await w.task(w.vans.id, 'Service the van', { operationalSince: ago(2) })
    expect((await lanes({ groupBy: 'date', from: ['VAN'] })).map(l => titles(l.rows))).toEqual([['Service the van']])
    expect((await lanes({ groupBy: 'date', priorities: ['HIGH'] })).map(l => l.open)).toEqual([2])
    expect(await lanes({ operational: false })).toEqual([])
  })

  it('has its rows’ days in what Timeline covers, its own and those beneath, and not where it is left out', async () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
    await operational('Certificate', 3, { planFinish: day('2026-03-04') })
    const patch = await operational('Patch', 2, { planStart: day('2026-04-01') })
    await w.task(w.bakery.id, 'Bug', { parentId: patch.id, planFinish: day('2026-06-09') })
    const covers = async (args: RoadmapArgs & { groupBy?: GroupBy }) => (await getRoadmap({ dates: true, ...args }, as(w.owner))).covers
    for (const groupBy of ['project', 'date', 'product'] as const) expect(await covers({ groupBy })).toEqual({ from: '2026-03-04', to: '2026-06-09' })
    expect(await covers({ projectId: w.bakery.id })).toEqual({ from: '2026-03-04', to: '2026-06-09' })
    expect(await covers({ operational: false })).toBeNull()
  })

  it('tells nothing of a project the reader can’t see, even where theirs is under it @SC-2609', async () => {
    const van = await w.task(w.vans.id, 'Service the van', { operationalSince: ago(9) })
    await operational('Book the garage', 1, { parentId: van.id })
    expect(await lanes({ groupBy: 'date' }, w.baker)).toMatchObject([{ open: 1, rows: [{ title: 'Book the garage' }] }])
    expect(await lanes({ groupBy: 'date' })).toMatchObject([{ open: 1, rows: [{ title: 'Service the van' }] }])
    expect(await lanes({}, w.outsider)).toEqual([])
  })

  it('is what a release that waits on it is told, in Flow @SC-2607', async () => {
    const day = await w.milestone(w.bakery.id, 'Opening day'), release = await w.epic(w.bakery.id, 'Release', { milestoneId: day.id }), patch = await operational('Patch')
    await w.block(release, patch)
    const [card] = (await roadmap({ flow: true })).flatMap(g => g.sections).flatMap(s => s.cards)
    expect(card!.flow!.elsewhere).toMatchObject([{ title: 'Patch', where: 'operational', milestone: null, operational: true }])
  })
})

describe('its page @SC-2606', () => {
  it('has what is open in the lane’s order, and what is done newest first with its months, archived since or not', async () => {
    await operational('Patch', 3)
    await operational('Under way', 1, { state: 'IN_PROGRESS' })
    const done = (title: string, at: string, more = {}) => operational(title, 90, { state: 'DONE', doneAt: new Date(at), ...more })
    await done('November', '2026-11-28T10:00:00Z', { archived: true })
    await done('Late in November', '2026-11-30T23:30:00Z')
    await done('December', '2026-12-14T10:00:00Z', { archived: true })
    await operational('Given up', 9, { archived: true })
    expect(titles((await page()).tasks)).toEqual(['Under way', 'Patch'])
    const found = await page({ tab: 'done' })
    expect([titles(found.tasks), found.counts, found.months]).toEqual([['December', 'Late in November', 'November'], { open: 2, done: 3 }, [{ month: '2026-12', count: 1 }, { month: '2026-11', count: 2 }]])
    // Where the reader is, it was December already.
    expect((await page({ tab: 'done', timeZone: 'Australia/Sydney' })).months).toEqual([{ month: '2026-12', count: 2 }, { month: '2026-11', count: 1 }])
    expect((await page({ tab: 'done', limit: 1 })).left).toBe(2)
  })

  it('is searched by title, number or key, and filtered, and its counts stay', async () => {
    const patch = await operational('Patch 100%', 3, { priority: 'HIGH' })
    await operational('Licence', 2)
    expect(titles((await page({ text: 'patch 100%' })).tasks)).toEqual(['Patch 100%'])
    expect(titles((await page({ text: '%' })).tasks)).toEqual(['Patch 100%'])
    expect(titles((await page({ text: `BAKE-${patch.number}` })).tasks)).toEqual(['Patch 100%'])
    const high = await page({ priorities: ['HIGH'] })
    expect([titles(high.tasks), high.counts, high.options.statuses]).toEqual([['Patch 100%'], { open: 2, done: 0 }, [{ id: 'TODO:To do', name: 'To do', state: 'TODO' }]])
    expect((await page({ statuses: ['TODO:To do'] })).tasks).toHaveLength(2)
    expect((await page({ statuses: ['DONE:Done'] })).tasks).toHaveLength(0)
  })

  it('is of the projects the reader sees, and refuses one they can’t and what it doesn’t know', async () => {
    await w.task(w.vans.id, 'Service the van', { operationalSince: ago(2) })
    expect((await page({}, w.baker)).counts).toEqual({ open: 0, done: 0 })
    expect((await refusal(page({ projectId: w.vans.id }, w.baker)))?.[0]).toBe(404)
    for (const wrong of [{ tab: 'all' }, { timeZone: 'Nowhere/Land' }, { limit: 0 }, { text: 3 }]) expect((await refusal(page(wrong as never)))?.[0]).toBe(400)
  })
})
