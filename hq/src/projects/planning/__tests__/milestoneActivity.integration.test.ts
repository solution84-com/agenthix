/** A milestone's Activity: every change of it, from either side, with a task shown only to who sees it (RD10; access.md A14, A16). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../../test/db'
import { createAgent } from '../../../test/factories'
import { chatCtx, chatSession } from '../../../server/controlplane/__tests__/controlPlaneFixtures'
import { updateMilestoneOp } from '../../../server/controlplane/planOps'
import { createTaskOp } from '../../../server/controlplane/taskWriteOps'
import { updateTaskPlan } from '../../planOperations'
import { ctx } from '../../__tests__/projectsHarness'
import { getMilestoneActivity, MILESTONE_ACTIVITY_PAGE } from '../milestoneActivityRead'
import { createMilestone, deleteMilestone, releaseMilestone, reopenMilestone, takeOffMilestone, updateMilestone } from '../milestoneOperations'
import { planWorld, refusal } from './planWorld'

async function world() {
  const w = await planWorld()
  const day = await createMilestone({ projectId: w.bakery.id, name: 'Opening day', date: '2027-05-01' }, ctx(w.baker))
  const read = async (who: { id: string }) => (await getMilestoneActivity({ milestoneId: day.id }, ctx(who))).rows
  const put = (taskId: string, milestoneId: string | null = day.id) => updateTaskPlan({ taskId, milestoneId }, ctx(w.owner))
  return { ...w, day, read, put }
}

describe("a milestone's Activity @SC-2429", () => {
  it('has each change of it, by whom, with what its name and date were and became; a change to the same is none', async () => {
    const w = await world()
    await updateMilestone({ milestoneId: w.day.id, name: 'Grand opening', date: '2027-05-08', description: 'The whole street' }, ctx(w.owner))
    await updateMilestone({ milestoneId: w.day.id, name: 'Grand opening', date: '2027-05-08' }, ctx(w.owner))
    await updateMilestone({ milestoneId: w.day.id, date: null }, ctx(w.baker))
    await releaseMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    expect((await refusal(updateMilestone({ milestoneId: w.day.id, name: 'No' }, ctx(w.baker))))?.[0]).toBe(409)
    await reopenMilestone({ milestoneId: w.day.id }, ctx(w.owner))
    await releaseMilestone({ milestoneId: w.day.id }, ctx(w.owner))
    expect((await w.read(w.baker)).map(r => [r.kind, r.name, r.tasks, r.detail])).toEqual([
      ['RELEASED', 'Olive', 0, {}], ['REOPENED', 'Olive', 0, {}], ['RELEASED', 'You', 0, {}],
      ['EDITED', 'You', 0, { fields: ['date'], date: { from: '2027-05-08', to: null } }],
      ['EDITED', 'Olive', 0, { fields: ['name', 'date', 'description'], name: { from: 'Opening day', to: 'Grand opening' }, date: { from: '2027-05-01', to: '2027-05-08' } }],
      ['CREATED', 'You', 0, {}],
    ])
  })

  it('has a task put on it and taken off from either side, on both milestones when it moves; setting the same one again is none', async () => {
    const w = await world()
    const next = await createMilestone({ projectId: w.bakery.id, name: 'Next' }, ctx(w.owner))
    const bread = await w.task(w.bakery.id, 'Choose the bread')
    await w.put(bread.id)
    await w.put(bread.id)
    await w.put(bread.id, next.id)
    await w.put(bread.id)
    await takeOffMilestone({ milestoneId: w.day.id, taskId: bread.id }, ctx(w.baker))
    const said = (rows: Awaited<ReturnType<typeof w.read>>) => rows.map(r => [r.kind, r.name, r.task?.title ?? null])
    expect(said(await w.read(w.baker))).toEqual([
      ['TASK_TAKEN_OFF', 'You', 'Choose the bread'], ['TASK_ADDED', 'Olive', 'Choose the bread'], ['TASK_TAKEN_OFF', 'Olive', 'Choose the bread'],
      ['TASK_ADDED', 'Olive', 'Choose the bread'], ['CREATED', 'You', null],
    ])
    expect(said((await getMilestoneActivity({ milestoneId: next.id }, ctx(w.owner))).rows)).toEqual([
      ['TASK_TAKEN_OFF', 'You', 'Choose the bread'], ['TASK_ADDED', 'You', 'Choose the bread'], ['CREATED', 'You', null],
    ])
    expect(JSON.stringify(await prisma.taskActivity.findMany({ where: { taskId: bread.id } }))).not.toContain(w.day.id)
  })

  it("gives those a reader can't see as who and how many, in one line when they were moved together @AS7", async () => {
    const w = await world()
    const hidden = [await w.task(w.ovens.id, 'Secret oven'), await w.task(w.vans.id, 'Secret van'), await w.task(w.ovens.id, 'Secret brick')]
    const bread = await w.task(w.bakery.id, 'Choose the bread')
    for (const t of [hidden[0]!, hidden[1]!, bread, hidden[2]!]) await w.put(t.id)
    await takeOffMilestone({ milestoneId: w.day.id, addedBy: w.owner.id }, ctx(w.baker))
    const rows = await w.read(w.baker)
    expect(rows.map(r => [r.kind, r.name, r.tasks, r.task?.title ?? null])).toEqual([
      ['TASK_TAKEN_OFF', 'You', 3, null], ['TASK_ADDED', 'Olive', 1, null], ['TASK_ADDED', 'Olive', 1, 'Choose the bread'], ['TASK_ADDED', 'Olive', 2, null], ['CREATED', 'You', 0, null],
    ])
    for (const secret of ['Secret', 'OVEN', 'VAN', ...hidden.map(t => t.id), w.ovens.id, w.vans.id]) expect(JSON.stringify(rows)).not.toContain(secret)
    expect((await w.read(w.owner)).filter(r => r.task?.title.startsWith('Secret'))).toHaveLength(6)
  })

  it("names an agent that did it, but not on a task the reader can't see", async () => {
    const w = await world()
    const agent = await createAgent({ name: 'Kernel' })
    await chatSession(w.owner.id, agent.id)
    await updateMilestoneOp(chatCtx(w.owner.id, 'MEMBER', { agentId: agent.id }), { milestoneId: w.day.id, released: true })
    await updateMilestoneOp(chatCtx(w.owner.id, 'MEMBER', { agentId: agent.id }), { milestoneId: w.day.id, released: false })
    await createTaskOp(chatCtx(w.owner.id, 'MEMBER', { agentId: agent.id }), { projectId: w.ovens.id, title: 'Secret oven', milestoneId: w.day.id })
    expect((await w.read(w.baker)).map(r => [r.kind, r.by, r.name])).toEqual([['TASK_ADDED', 'agent', null], ['REOPENED', 'agent', 'Kernel'], ['RELEASED', 'agent', 'Kernel'], ['CREATED', 'person', 'You']])
    expect((await w.read(w.owner))[0]).toMatchObject({ name: 'Kernel', task: { title: 'Secret oven' } })
  })

  it('is read a page at a time, none lost between them, though many share one moment', async () => {
    const w = await world()
    const at = new Date()
    await prisma.milestoneActivity.createMany({ data: Array.from({ length: MILESTONE_ACTIVITY_PAGE + 20 }, () => ({ milestoneId: w.day.id, kind: 'EDITED' as const, userId: w.owner.id, detail: { fields: ['description'] }, createdAt: at })) })
    const first = await getMilestoneActivity({ milestoneId: w.day.id }, ctx(w.baker))
    const rest = await getMilestoneActivity({ milestoneId: w.day.id, before: first.rows.at(-1)!.id }, ctx(w.baker))
    expect([first.rows.length, first.more, rest.rows.length, rest.more]).toEqual([MILESTONE_ACTIVITY_PAGE, true, 21, false])
    expect(new Set([...first.rows, ...rest.rows].map(r => r.id)).size).toBe(MILESTONE_ACTIVITY_PAGE + 21)
  })

  it('says nothing of a task a refused call never made', async () => {
    const w = await world()
    const agent = await createAgent()
    await chatSession(w.owner.id, agent.id)
    await expect(createTaskOp(chatCtx(w.owner.id, 'MEMBER', { agentId: agent.id }), { projectId: w.bakery.id, title: 'New', milestoneId: w.day.id, planStart: '2027-04-02', planFinish: '2027-04-01' })).rejects.toThrow()
    expect((await w.read(w.baker)).map(r => r.kind)).toEqual(['CREATED'])
  })

  it('goes with the milestone, and outlives a task', async () => {
    const w = await world()
    const bread = await w.task(w.bakery.id, 'Choose the bread')
    await w.put(bread.id)
    await prisma.task.delete({ where: { id: bread.id } })
    expect((await w.read(w.owner))[0]).toMatchObject({ kind: 'TASK_ADDED', tasks: 1, task: null })
    await deleteMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    expect(await prisma.milestoneActivity.count()).toBe(0)
  })
})
