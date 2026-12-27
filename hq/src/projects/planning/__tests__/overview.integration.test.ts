/** A project's Overview: its milestones, what needs someone, and what is happening now; and to who doesn't see the work, only the plan (RD13 to RD17). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { LOST_ACCESS_REASON, MANIFEST_BLOCKED_REASON, NO_AGENT_REASON, REWORDED_REASON, WAITING_FOR_ANSWER_REASON } from '../../../agents/taskExecutionReasons'
import { prisma } from '../../../test/db'
import { createAgent, joinProjectAs } from '../../../test/factories'
import { milestoneAddress } from '../milestoneAddress'
import { getProjectOverview, OVERVIEW_MILESTONES } from '../overviewRead'
import { updateMilestone } from '../milestones'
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

describe('are we on track @SC-2439', () => {
  it('says a moved milestone’s date before its last move, and nothing for one dated once, edited otherwise, or whose date went', async () => {
    const w = await world()
    const day = await w.milestone(w.bakery.id, 'Opening day', { date: null })
    const from = async () => (await w.read(w.baker)).milestones.ours[0]!.movedFrom
    const change = (patch: { date?: string | null; name?: string }) => updateMilestone({ milestoneId: day.id, ...patch }, null)
    await change({ date: '2027-05-01' })
    expect(await from()).toBeNull()
    await change({ date: '2027-05-08' })
    await change({ date: '2027-05-20' })
    await change({ name: 'Opening week' })
    expect(await from()).toBe('2027-05-08')
    await change({ date: null })
    expect(await from()).toBeNull()
  })

  it("shows its own milestones and the others it is part of, each next first and up to three, with the one total, both sides of it, and how many are at risk", async () => {
    const w = await world()
    const day = await w.milestone(w.bakery.id, 'Opening day'), delivery = await w.milestone(w.vans.id, 'First delivery', { date: new Date('2027-04-20') })
    await w.task(w.bakery.id, 'Pack the bread', { milestoneId: delivery.id, planFinish: new Date('2027-04-25') })
    await w.task(w.vans.id, 'Secret van', { milestoneId: delivery.id })
    await w.task(w.ovens.id, 'Secret oven', { milestoneId: day.id, state: 'DONE' })
    const { milestones } = await w.read(w.baker)
    expect(milestones).toEqual({
      ours: [{ milestone: expect.objectContaining({ key: `BAKE-${day.number}` }), total: { done: 1, total: 1, atRisk: 0 }, split: { here: null, others: { done: 1, total: 1 } }, unseen: 1, movedFrom: null }],
      others: [{ milestone: { name: 'First delivery', date: '2027-04-20', released: false, address: milestoneAddress(delivery.id) }, total: { done: 0, total: 2, atRisk: 1 }, split: { here: { done: 0, total: 1 }, others: { done: 0, total: 1 } }, unseen: 1, movedFrom: null }],
    })
    // Sooner ones of its own don't push the others off, nor the other way round.
    for (let i = 0; i < OVERVIEW_MILESTONES; i++) await w.milestone(w.bakery.id, `M${i}`, { date: new Date('2027-04-12') })
    const more = (await w.read(w.baker)).milestones
    expect([more.ours.map(m => m.milestone.name), more.others.map(m => m.milestone.name)]).toEqual([['M0', 'M1', 'M2'], ['First delivery']])
    const ovens = (await w.read(w.owner, w.ovens.id)).milestones
    expect([ovens.ours, ovens.others.map(m => m.milestone.name)]).toEqual([[], ['Opening day']])
  })
})

describe('what needs someone @SC-2439', () => {
  it('says who asks, why a run failed, what has no agent and what is held, the reader’s own first, and nothing that waits for an answer elsewhere', async () => {
    const w = await world()
    await w.work('Reworded', 'RUN_BLOCKED', REWORDED_REASON, { rewordedAt: new Date(), rewordedById: w.baker.id })
    await w.work('No agent', 'RUN_NONE', NO_AGENT_REASON, { assignedAgentId: null })
    await w.work('It failed', 'RUN_FAILED', 'The oven was cold', { planFinish: new Date('2027-01-01') })
    await w.work('Asks', 'RUN_BLOCKED', MANIFEST_BLOCKED_REASON)
    // Asked before its words were changed: what it asks comes first.
    await prisma.task.updateMany({ where: { title: 'Asks' }, data: { rewordedAt: new Date(), rewordedById: w.baker.id } })
    await w.work('Asks someone else', 'RUN_BLOCKED', MANIFEST_BLOCKED_REASON, { runOnBehalfOfUserId: w.baker.id })
    await w.work('Waits for another agent', 'RUN_BLOCKED', WAITING_FOR_ANSWER_REASON)
    await w.work('Failed, then done', 'RUN_FAILED', 'x', { state: 'DONE' })
    const { needs } = await w.read(w.owner)
    expect(needs).toMatchObject([
      { kind: 'asks', ask: 'approval', mine: true, agent: { name: 'Kernel' }, task: { title: 'Asks' } }, { kind: 'failed', why: 'The oven was cold' }, { kind: 'noAgent' },
      { kind: 'held', changedBy: 'Bram' }, { kind: 'asks', mine: false, whose: 'Bram', task: { title: 'Asks someone else' } },
    ])
    expect(needs).toHaveLength(5)
  })
})

describe('a task whose person could not work there any more @SC-2439', () => {
  it('is shown to who can settle it, saying whether they can work there again; to anyone else as any other task', async () => {
    const w = await world()
    const admin = await prisma.user.create({ data: { displayName: 'Ada' } })
    await joinProjectAs(w.bakery.id, admin.id, 'ADMIN')
    await w.work('Was the baker’s', 'RUN_BLOCKED', LOST_ACCESS_REASON, { onBehalfOfUserId: w.baker.id, planFinish: new Date('2027-04-01') })
    const row = async (who: { id: string }) => (await w.read(who)).needs[0]
    expect(await row(admin)).toMatchObject({ kind: 'lostAccess', person: { userId: w.baker.id, name: 'Bram' }, worksHere: false })
    // Any Member may choose its owner, so it is asked of Olive too; a Viewer is told nothing of it.
    expect(await row(w.owner)).toMatchObject({ kind: 'lostAccess' })
    const viewer = await prisma.user.create({ data: { displayName: 'Vic' } })
    await joinProjectAs(w.bakery.id, viewer.id, 'VIEWER')
    expect(await row(viewer)).toBeUndefined()
    await prisma.projectMember.updateMany({ where: { projectId: w.bakery.id, userId: w.baker.id }, data: { role: 'MEMBER' } })
    expect(await row(admin)).toMatchObject({ kind: 'lostAccess', worksHere: true })
    await prisma.project.update({ where: { id: w.bakery.id }, data: { closedAt: new Date() } })
    expect(await row(admin)).toBeUndefined()
  })
})

it("counts the tasks by state; a Viewer, a Planner and someone its tasks are open to get those and nothing of the work @AS3 @SC-2440", async () => {
  const w = await world()
  await w.work('It failed', 'RUN_FAILED', 'Private reason')
  await w.work('Bake', 'RUN_ACTIVE', null, { runId: 'run-1', state: 'IN_PROGRESS' })
  await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
  const stranger = (await planStranger())
  await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'OPEN' } })
  for (const who of [w.baker, w.outsider, stranger]) {
    const overview = await w.read(who)
    expect([overview.needs, overview.counts]).toEqual([[], { BACKLOG: 0, TODO: 1, IN_PROGRESS: 1, DONE: 0, total: 2 }])
    expect(JSON.stringify(overview)).not.toMatch(/Private reason|run-1|RUN_/)
  }
  await prisma.project.update({ where: { id: w.bakery.id }, data: { accessLevel: 'PRIVATE' } })
  expect(await refusal(w.read(stranger))).toEqual(await refusal(w.read(stranger, 'no-such-project')))
})

const planStranger = () => prisma.user.create({ data: {} })
