/** A project's Overview: its milestones, what needs someone, and what is happening now; and to who doesn't see the work, only the plan (RD13 to RD17). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { MANIFEST_BLOCKED_REASON, NO_AGENT_REASON, REWORDED_REASON, WAITING_FOR_ANSWER_REASON, WAITING_FOR_SLOT_REASON } from '../../../agents/taskExecutionReasons'
import { prisma } from '../../../test/db'
import { createAgent, joinProjectAs } from '../../../test/factories'
import { getProjectOverview, OVERVIEW_MILESTONES, OVERVIEW_ROWS } from '../overviewRead'
import { as, planWorld, refusal } from './planWorld'

const TODAY = '2027-04-10'

async function world() {
  const w = await planWorld()
  const agent = await createAgent({ name: 'Kernel' })
  const read = (who: { id: string }, projectId = w.bakery.id) => getProjectOverview({ projectId, today: TODAY }, as(who))
  const work = (title: string, runState: string, runStateReason: string | null = null, more: Record<string, unknown> = {}) =>
    w.task(w.bakery.id, title, { assignedAgentId: agent.id, runState, runStateReason, ...more })
  return { ...w, agent, read, work }
}
const said = (o: Awaited<ReturnType<typeof getProjectOverview>>) => o.attention.map(r => [r.kind, r.task.title])

describe('are we on track @SC-2439', () => {
  it("shows up to three milestones, next first: the project's own whole, another's with its part; each with how many are at risk", async () => {
    const w = await world()
    const day = await w.milestone(w.bakery.id, 'Opening day'), delivery = await w.milestone(w.vans.id, 'First delivery', { date: new Date('2027-04-20') })
    await w.task(w.bakery.id, 'Pack the bread', { milestoneId: delivery.id, planFinish: new Date('2027-04-25') })
    await w.task(w.vans.id, 'Secret van', { milestoneId: delivery.id })
    await w.task(w.ovens.id, 'Secret oven', { milestoneId: day.id, state: 'DONE' })
    const { milestones } = await w.read(w.baker)
    expect(milestones).toEqual([
      { milestone: { name: 'First delivery', date: '2027-04-20', releasedAt: null }, whole: false, ours: false, progress: { done: 0, total: 1 }, unseen: 0, atRisk: 1 },
      expect.objectContaining({ milestone: expect.objectContaining({ key: `BAKE-${day.number}` }), whole: true, ours: true, progress: { done: 1, total: 1 }, unseen: 1, atRisk: 0 }),
    ])
    for (let i = 0; i < OVERVIEW_MILESTONES; i++) await w.milestone(w.bakery.id, `M${i}`)
    expect((await w.read(w.baker)).milestones).toHaveLength(OVERVIEW_MILESTONES)
    expect((await w.read(w.owner, w.ovens.id)).milestones.map(m => [m.milestone.name, m.ours])).toEqual([['Opening day', false]])
  })
})

describe('what needs someone @SC-2439', () => {
  it('says what waits for a person, why a run failed, what has no agent and what is held, in that order, before what is late or at risk', async () => {
    const w = await world()
    const day = await w.milestone(w.bakery.id, 'Opening day')
    await w.task(w.bakery.id, 'Order flour', { planFinish: new Date('2027-04-09'), assignedAgentId: w.agent.id })
    await w.task(w.bakery.id, 'Paint the sign', { planFinish: new Date('2027-05-03'), milestoneId: day.id })
    await w.task(w.bakery.id, 'Due today', { planFinish: new Date(TODAY) })
    await w.work('Reworded', 'RUN_BLOCKED', REWORDED_REASON, { rewordedAt: new Date(), rewordedById: w.baker.id })
    await w.work('No agent', 'RUN_NONE', NO_AGENT_REASON, { assignedAgentId: null })
    await w.work('It failed', 'RUN_FAILED', 'The oven was cold', { planFinish: new Date('2027-01-01') })
    await w.work('Asks', 'RUN_BLOCKED', MANIFEST_BLOCKED_REASON)
    // Asked before its words were changed: what it asks comes first.
    await prisma.task.updateMany({ where: { title: 'Asks' }, data: { rewordedAt: new Date(), rewordedById: w.baker.id } })
    await w.work('Asks someone else', 'RUN_BLOCKED', MANIFEST_BLOCKED_REASON, { runOnBehalfOfUserId: w.baker.id })
    await w.work('Waits for another agent', 'RUN_BLOCKED', WAITING_FOR_ANSWER_REASON)
    await w.work('Failed, then done', 'RUN_FAILED', 'x', { state: 'DONE' })
    const overview = await w.read(w.owner)
    expect(said(overview)).toEqual([
      ['waiting', 'Asks'], ['waiting', 'Asks someone else'], ['failed', 'It failed'], ['noAgent', 'No agent'], ['held', 'Reworded'],
    ])
    expect(overview.more).toBe(2)
    expect(overview.attention).toMatchObject([
      { ask: 'approval', forYou: true, agent: { name: 'Kernel' } }, { forYou: false }, { why: 'The oven was cold' }, {}, { changedBy: 'Bram' },
    ])
  })

  it('lists every one that waits for a person, and fills up to five with what is late, then at risk', async () => {
    const w = await world()
    const day = await w.milestone(w.bakery.id, 'Opening day')
    for (let i = 0; i < 4; i++) await w.task(w.bakery.id, `Late ${i}`, { planFinish: new Date(`2027-04-0${i + 1}`) })
    for (let i = 0; i < 3; i++) await w.task(w.bakery.id, `Risky ${i}`, { planFinish: new Date('2027-05-02'), milestoneId: day.id })
    const few = await w.read(w.owner)
    expect([said(few), few.more]).toEqual([[['late', 'Late 0'], ['late', 'Late 1'], ['late', 'Late 2'], ['late', 'Late 3'], ['atRisk', 'Risky 0']], 2])
    expect(few.attention[4]).toMatchObject({ why: 'Due 1 day after Opening day' })
    for (let i = 0; i < OVERVIEW_ROWS + 1; i++) await w.work(`Asks ${i}`, 'RUN_BLOCKED', MANIFEST_BLOCKED_REASON)
    const many = await w.read(w.owner)
    expect([many.attention.length, many.more]).toEqual([OVERVIEW_ROWS + 1, 7])
  })
})

describe('what is happening now @SC-2439', () => {
  it('counts the tasks by state, and says what runs, by whom and since when; one its site holds is not running yet', async () => {
    const w = await world()
    const running = await w.work('Bake', 'RUN_ACTIVE', null, { runId: 'run-1', state: 'IN_PROGRESS' })
    await w.work('In line at its site', 'RUN_ACTIVE', WAITING_FOR_SLOT_REASON, { runId: 'run-2' })
    const at = new Date('2027-04-10T09:00:00Z')
    await prisma.taskActivity.create({ data: { taskId: running.id, kind: 'RUN_STARTED', runId: 'run-1', detail: {}, createdAt: at } })
    const overview = await w.read(w.owner)
    expect(overview.counts).toEqual({ BACKLOG: 0, TODO: 1, IN_PROGRESS: 1, DONE: 0, total: 2 })
    expect(overview.running).toEqual([{ task: { id: running.id, key: `BAKE-${running.number}`, title: 'Bake' }, agent: { id: w.agent.id, name: 'Kernel', handle: w.agent.handle }, since: at }])
    expect(overview.attention).toEqual([])
  })
})

it("a Viewer, a Planner and someone its tasks are open to get what is late or at risk, and nothing of the work @AS3 @SC-2440", async () => {
  const w = await world()
  await w.work('It failed', 'RUN_FAILED', 'Private reason')
  await w.work('Asks, and is late', 'RUN_BLOCKED', MANIFEST_BLOCKED_REASON, { planFinish: new Date('2027-04-01') })
  await w.work('Bake', 'RUN_ACTIVE', null, { runId: 'run-1' })
  await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
  const stranger = (await planStranger())
  await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'OPEN' } })
  for (const who of [w.baker, w.outsider, stranger]) {
    const overview = await w.read(who)
    expect([said(overview), overview.more, overview.running, overview.counts.total]).toEqual([[['late', 'Asks, and is late']], 0, [], 3])
    expect(JSON.stringify(overview)).not.toMatch(/Private reason|run-1|RUN_/)
  }
  await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'PRIVATE' } })
  expect(await refusal(w.read(stranger))).toEqual(await refusal(w.read(stranger, 'no-such-project')))
})

const planStranger = () => prisma.user.create({ data: {} })
