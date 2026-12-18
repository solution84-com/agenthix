/** The milestone tools and get_roadmap, by each kind of caller: what is elsewhere is a name or a number (access.md A12 to A14). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../../test/db'
import { createAgent } from '../../../test/factories'
import { planWorld } from '../../../projects/planning/__tests__/planWorld'
import { createMilestoneOp, deleteMilestoneOp, listMilestonesOp, updateMilestoneOp } from '../planOps'
import { getRoadmapOp } from '../roadmapOp'
import type { CallerContext } from '../types'
import { chatCtx, chatSession, expectForbidden, runCtx } from './controlPlaneFixtures'

const connection = (userId: string, projectIds: string[] | null = null): CallerContext =>
  ({ kind: 'connection', connection: { id: 'c', userId, role: 'MEMBER', projectIds, groups: ['read', 'change_tasks'] } }) as never

async function world() {
  const w = await planWorld()
  const agent = await createAgent()
  await chatSession(w.owner.id, agent.id)
  const day = await w.milestone(w.bakery.id, 'Opening day')
  const open = await w.epic(w.bakery.id, 'Open the shop', { milestoneId: day.id })
  const oven = await w.epic(w.ovens.id, 'Secret oven', { milestoneId: day.id, planFinish: new Date('2027-05-03') })
  const brick = await w.task(w.ovens.id, 'Secret brick', { parentId: oven.id, state: 'DONE' })
  return { ...w, agent, day, open, oven, brick, key: `BAKE-${day.number}` }
}
const said = (r: Awaited<ReturnType<typeof getRoadmapOp>>) => r.milestones!.map(m => [m.name, m.done, m.total, m.tasks.map(t => t.title)])

describe('get_roadmap @AS7 @SC-2434', () => {
  it("in a project is that project's, whether it is named or not, and what is elsewhere a number", async () => {
    const w = await world()
    const run = runCtx(w.bakery.id, { taskId: w.open.id })
    const roadmap = await getRoadmapOp(run, {})
    expect(roadmap.milestones).toEqual([{
      milestoneId: w.day.id, key: w.key, project: 'BAKE', name: 'Opening day', date: '2027-05-01', done: 1, total: 3, atRisk: 1, tasksOutOfSight: 2,
      tasks: [{ taskId: w.open.id, key: `BAKE-${w.open.number}`, title: 'Open the shop', type: 'Epic', column: 'To do', state: 'TODO', project: 'BAKE', due: null }],
    }])
    expect(await getRoadmapOp(run, { projectId: w.bakery.id })).toEqual(roadmap)
    await expectForbidden(getRoadmapOp(run, { projectId: w.ovens.id }))
    const elsewhere = await getRoadmapOp(runCtx(w.ovens.id, { taskId: w.oven.id }), {})
    expect(elsewhere.milestones!).toMatchObject([{ inAnotherProject: true, done: 1, total: 3, atRisk: 1, tasksOutOfSight: 1, tasks: [{ title: 'Secret oven', atRisk: 'Due after its milestone', done: 1, total: 1 }] }])
    expect(elsewhere.milestones![0]).not.toHaveProperty('milestoneId')
    expect(JSON.stringify(elsewhere)).not.toMatch(/BAKE|Open the shop|Opening day|2027-05-01/)
  })

  it("for a person is every project they see, and no more than a connection is limited to", async () => {
    const w = await world()
    const whole = [['Opening day', 1, 3, ['Secret oven', 'Open the shop']]]
    expect(said(await getRoadmapOp(chatCtx(w.owner.id), {}))).toEqual(whole)
    expect(said(await getRoadmapOp(connection(w.owner.id), {}))).toEqual(whole)
    expect(said(await getRoadmapOp(connection(w.baker.id), {}))).toEqual([['Opening day', 1, 3, ['Open the shop']]])
    expect(said(await getRoadmapOp(connection(w.owner.id, [w.ovens.id]), {}))).toEqual([['Opening day', 1, 3, ['Secret oven']]])
    await expectForbidden(getRoadmapOp(connection(w.owner.id, [w.ovens.id]), { projectId: w.bakery.id }))
    await expectForbidden(getRoadmapOp(connection(w.baker.id), { projectId: w.ovens.id }))
  })
})

describe('get_roadmap, what is not a card @SC-2434', () => {
  it("counts a milestone's ungrouped tasks, and lists the epics and initiatives with no milestone, of the projects the call reaches alone", async () => {
    const w = await world()
    await w.task(w.bakery.id, 'Sweep', { milestoneId: w.day.id, state: 'DONE' })
    await w.epic(w.bakery.id, 'Second shop')
    await w.epic(w.ovens.id, 'Secret plan')
    await w.task(w.bakery.id, 'Loose')
    const read = async (who: CallerContext) => { const r = await getRoadmapOp(who, {}); return [r.milestones![0]!.ungroupedTasks, r.noMilestone!.map(t => t.title).sort()] }
    expect(await read(connection(w.owner.id))).toEqual([{ done: 1, total: 1, atRisk: 0 }, ['Second shop', 'Secret plan']])
    for (const who of [connection(w.baker.id), connection(w.owner.id, [w.bakery.id]), runCtx(w.bakery.id, { taskId: w.open.id })]) expect(await read(who)).toEqual([{ done: 1, total: 1, atRisk: 0 }, ['Second shop']])
  })
})

describe('the milestone tools @SC-2434', () => {
  it('make one with no date, change it by its key, release it and reopen it', async () => {
    const w = await world()
    const me = connection(w.baker.id)
    const made = await createMilestoneOp(me, { projectId: w.bakery.id, name: 'Second shop' })
    expect(made.date).toBeNull()
    const key = `BAKE-${(await prisma.milestone.findUniqueOrThrow({ where: { id: made.milestoneId } })).number}`
    expect(await updateMilestoneOp(me, { milestoneId: key, date: '2028-01-02', released: true })).toMatchObject({ date: '2028-01-02', released: true })
    expect(await prisma.milestone.findUnique({ where: { id: made.milestoneId } })).toMatchObject({ releasedById: w.baker.id })
    await expect(updateMilestoneOp(me, { milestoneId: key, name: 'Other' })).rejects.toThrow('has been released')
    // A field refused leaves it released: the reopen is not made before the fields are checked.
    for (const name of ['', 'x'.repeat(201)]) {
      await expect(updateMilestoneOp(me, { milestoneId: key, name, released: false })).rejects.toMatchObject({ code: 'invalid' })
    }
    expect((await prisma.milestone.findUniqueOrThrow({ where: { id: made.milestoneId } })).releasedAt).not.toBeNull()
    expect(await prisma.milestoneActivity.count({ where: { milestoneId: made.milestoneId, kind: 'REOPENED' } })).toBe(0)
    expect(await updateMilestoneOp(me, { milestoneId: key, name: 'Other', released: false })).toMatchObject({ name: 'Other', released: false })
    await expect(updateMilestoneOp(me, { milestoneId: key })).rejects.toThrow('Name at least one thing')
    await deleteMilestoneOp(me, { milestoneId: key })
    expect((await listMilestonesOp(me, { projectId: w.bakery.id })).milestones.map(m => m.name)).toEqual(['Opening day'])
  })

  it('answer a call limited to other projects, or a run kept to its own, as if it named nothing @AS8', async () => {
    const w = await world()
    for (const caller of [connection(w.owner.id, [w.ovens.id]), runCtx(w.ovens.id, { taskId: w.oven.id })]) {
      for (const milestoneId of [w.key, w.day.id, 'BAKE-999', 'no-such-milestone']) {
        for (const call of [() => updateMilestoneOp(caller, { milestoneId, name: 'X' }), () => deleteMilestoneOp(caller, { milestoneId })]) {
          await expect(call()).rejects.toMatchObject({ code: 'not_found', message: 'Milestone not found' })
        }
      }
    }
    expect(await prisma.milestone.findUnique({ where: { id: w.day.id } })).toMatchObject({ name: 'Opening day' })
  })

  it("answer a key they can't open as one that names nothing @AS8", async () => {
    const w = await world()
    const van = await w.milestone(w.vans.id, 'First delivery')
    for (const milestoneId of [`VAN-${van.number}`, 'VAN-999', 'no-such-milestone']) {
      for (const call of [() => updateMilestoneOp(connection(w.baker.id), { milestoneId, name: 'X' }), () => deleteMilestoneOp(connection(w.baker.id), { milestoneId })]) {
        await expect(call()).rejects.toMatchObject({ code: 'not_found', message: 'Milestone not found' })
      }
    }
  })
})
