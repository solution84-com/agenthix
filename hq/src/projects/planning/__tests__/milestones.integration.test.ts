/** A milestone on any task, its page, its release, and taking tasks off it from either side (RM2, RM13, RD10, RD11; access.md A14 to A16). */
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
import { createAgent, joinProjectAs } from '../../../test/factories'
import { getTaskDetailsOp } from '../../../server/controlplane/taskOps'
import { createTaskOp, updateTaskOp } from '../../../server/controlplane/taskWriteOps'
import type { CallerContext } from '../../../server/controlplane/types'
import { listMilestonesOp } from '../../../server/controlplane/planOps'
import { chatCtx, chatSession, runCtx } from '../../../server/controlplane/__tests__/controlPlaneFixtures'
import { createTask } from '../../actions'
import { updateTaskPlan } from '../../planOperations'
import { getTask, getTaskByKey, getTasks } from '../../queries'
import { getTaskActivity } from '../../taskActivityQueries'
import { moveTask } from '../../taskColumnService'
import { createMilestone, deleteMilestone, releaseMilestone, reopenMilestone, takeOffMilestone, updateMilestone } from '../milestoneOperations'
import { getMilestoneActivity } from '../milestoneActivityRead'
import { milestoneAddress } from '../milestoneAddress'
import { getMilestoneByKey, getMilestoneChoices, getMilestoneOutOfSight, getMilestones } from '../milestoneReads'
import { getReleasedMilestones, getRoadmap } from '../roadmapRead'
import { getTimelineRows } from '../timelineRows'
import { ctx } from '../../__tests__/projectsHarness'
import { planWorld, refusal } from './planWorld'

const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })

async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.bakery.id, 'Opening day'), delivery = await w.milestone(w.vans.id, 'First delivery')
  const bread = await w.task(w.bakery.id, 'Choose the bread'), oven = await w.task(w.ovens.id, 'Secret oven')
  const brick = await w.task(w.ovens.id, 'Secret brick', { parentId: oven.id, state: 'DONE' })
  const key = `BAKE-${day.number}`
  const on = (taskId: string, milestoneId: string | null, who = w.owner) => updateTaskPlan({ taskId, milestoneId }, ctx(who))
  return { ...w, day, delivery, bread, oven, brick, key, on }
}

describe('a milestone on a task @SC-2426', () => {
  it('is any the person can open, in any project, for a task of any type they plan; it stays when the type changes', async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    expect((await row(w.oven.id)).milestoneId).toBe(w.day.id)
    await w.on(w.bread.id, w.key, w.baker)
    expect((await row(w.bread.id)).milestoneId).toBe(w.day.id)
    await moveTask(w.bread.id, { state: 'IN_PROGRESS' })
    expect((await row(w.bread.id)).milestoneId).toBe(w.day.id)
  })

  it("one they can't open answers as one that does not exist, by id and by key, and changes nothing @AS8", async () => {
    const w = await world()
    const missing = await refusal(w.on(w.bread.id, 'no-such-milestone', w.baker))
    expect(missing).toEqual([404, 'Milestone not found. Nothing was changed.'])
    for (const words of [w.delivery.id, `VAN-${w.delivery.number}`, 'VAN-999', 'NONE-1']) expect(await refusal(w.on(w.bread.id, words, w.baker))).toEqual(missing)
    expect(await refusal(updateTaskPlan({ taskId: w.bread.id, planFinish: '2027-04-01', milestoneId: w.delivery.id }, ctx(w.baker)))).toEqual(missing)
    expect(await refusal(createTask({ projectId: w.bakery.id, title: 'New', milestoneId: w.delivery.id } as never, ctx(w.baker)))).toEqual(missing)
    expect(await row(w.bread.id)).toMatchObject({ milestoneId: null, planFinish: null })
    expect(await prisma.task.count({ where: { title: 'New' } })).toBe(0)
  })

  it("is read by name and date where it can't be opened, its own or its nearest ancestor's, with no id and no key @AS7", async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    await joinProjectAs(w.ovens.id, w.outsider.id, 'MEMBER')
    const named = { name: 'Opening day', date: new Date('2027-05-01'), released: false }
    const [byId, byKey, list, child] = [
      await getTask({ taskId: w.oven.id }, ctx(w.outsider)), await getTaskByKey({ taskKey: `OVEN-${w.oven.number}` }, ctx(w.outsider)),
      await getTasks({ projectId: w.ovens.id }, ctx(w.outsider)), await getTask({ taskId: w.brick.id }, ctx(w.owner)),
    ]
    for (const t of [byId, byKey, ...list]) expect([t!.milestone, t!.milestoneId]).toEqual([named, null])
    expect([child!.milestone, child!.milestoneId]).toEqual([{ ...named, id: w.day.id, key: w.key }, null])
    expect((await getTask({ taskId: w.oven.id }, ctx(w.owner)))!.milestoneId).toBe(w.day.id)
    expect(JSON.stringify(await getRoadmap({ projectId: w.ovens.id, dates: true }, ctx(w.outsider)))).not.toContain(w.day.id)
    const answer = await updateTaskPlan({ taskId: w.oven.id, planFinish: '2027-04-01' }, ctx(w.outsider))
    expect(JSON.stringify(answer)).not.toContain(w.day.id)
  })

  it('a new task is made on one', async () => {
    const w = await world()
    const made = await createTask({ projectId: w.bakery.id, title: 'New', milestoneId: w.day.id } as never, ctx(w.baker))
    expect(made.milestoneId).toBe(w.day.id)
    expect((await getMilestoneActivity({ milestoneId: w.day.id }, ctx(w.baker))).rows).toMatchObject([{ kind: 'TASK_ADDED', name: 'You', task: { title: 'New' } }])
  })
})

describe('the milestones on a project’s timeline @AS7 @SC-2475', () => {
  it('give someone who can’t see the project of one its name and date, and nothing else', async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    await prisma.milestone.update({ where: { id: w.day.id }, data: { description: 'Quiet terms', releasedAt: new Date('2026-12-01') } })
    for (const role of ['VIEWER', 'PLANNER', 'MEMBER'] as const) {
      await prisma.projectMember.deleteMany({ where: { projectId: w.ovens.id, userId: w.outsider.id } })
      await joinProjectAs(w.ovens.id, w.outsider.id, role)
      const timeline = [await getRoadmap({ projectId: w.ovens.id, dates: true }, ctx(w.outsider)), await getReleasedMilestones({ projectId: w.ovens.id, dates: true }, ctx(w.outsider)), await getTimelineRows({ milestone: milestoneAddress(w.day.id), projectId: w.ovens.id }, ctx(w.outsider))]
      expect(timeline[1]).toMatchObject({ sections: [{ milestone: { name: 'Opening day', date: '2027-05-01', released: true } }] })
      const said = JSON.stringify(timeline)
      expect(said).toContain(w.oven.id)
      for (const secret of [w.day.id, w.key, w.bakery.id, 'BAKE', 'Bakery', 'Quiet terms', '2026-12-01', w.bread.id, w.bread.title]) expect(said, `${role}: ${secret}`).not.toContain(secret)
    }
  })
})

describe('a milestone @SC-2427', () => {
  it('has a name, and a date and a description if it has them, each cleared by null', async () => {
    const w = await world()
    const made = await createMilestone({ projectId: w.bakery.id, name: '  Second shop  ' }, ctx(w.baker))
    expect(made).toMatchObject({ name: 'Second shop', date: null, description: null })
    await updateMilestone({ milestoneId: made.id, date: '2028-01-02', description: 'In the old bank' }, ctx(w.baker))
    expect(await getMilestoneByKey({ milestoneKey: `BAKE-${made.number}` }, ctx(w.baker))).toMatchObject({ date: new Date('2028-01-02'), description: 'In the old bank' })
    expect(await updateMilestone({ milestoneId: made.id, date: null, description: null }, ctx(w.baker))).toMatchObject({ date: null, description: null })
    expect(await refusal(updateMilestone({ milestoneId: made.id, name: ' ' }, ctx(w.baker)))).toEqual([400, 'A milestone needs a name'])
  })

  it('its page says one total to everyone, and lists what each reader sees', async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    await w.on(w.bread.id, w.day.id)
    const owner = await getMilestoneByKey({ milestoneKey: w.key }, ctx(w.owner)), baker = await getMilestoneByKey({ milestoneKey: w.key }, ctx(w.baker))
    expect([owner.total, owner.unseen, owner.tasks.ungrouped.map(t => t.title)]).toEqual([{ done: 1, total: 3, atRisk: 0 }, 0, ['Choose the bread', 'Secret oven']])
    expect([baker.total, baker.unseen, baker.tasks.ungrouped.map(t => t.title), baker.mayPlan]).toEqual([{ done: 1, total: 3, atRisk: 0 }, 2, ['Choose the bread'], true])
    const listed = (await getMilestones({ projectId: w.bakery.id }, ctx(w.baker)))[0]
    expect(listed).toMatchObject({ key: w.key, unseen: 1, tasks: [{ title: 'Choose the bread' }] })
    for (const said of [baker, listed, await getMilestoneActivity({ milestoneId: w.day.id }, ctx(w.baker)), await getMilestoneOutOfSight({ milestoneId: w.day.id }, ctx(w.baker))]) {
      for (const hidden of ['Secret', 'OVEN', w.oven.id, w.brick.id, w.ovens.id]) expect(JSON.stringify(said)).not.toContain(hidden)
    }
  })

  it('a task may be put on those not released, of the projects the person sees', async () => {
    const w = await world()
    const names = async (who: { id: string }) => (await getMilestoneChoices(undefined, ctx(who))).map(m => m.name)
    expect([await names(w.owner), await names(w.baker), await names(w.outsider)]).toEqual([['Opening day', 'First delivery'], ['Opening day'], []])
    await releaseMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    expect(await names(w.owner)).toEqual(['First delivery'])
  })

  it('answers someone who sees nothing of its project as one that does not exist @AS8', async () => {
    const w = await world()
    const calls: ((args: { milestoneId: string }, context: ReturnType<typeof ctx>) => Promise<unknown>)[] = [
      getMilestoneActivity, getMilestoneOutOfSight, updateMilestone, deleteMilestone, releaseMilestone, reopenMilestone,
      (args, context) => takeOffMilestone({ ...args, taskId: w.bread.id }, context),
    ]
    for (const call of calls) {
      expect(await refusal(call({ milestoneId: w.day.id }, ctx(w.outsider)))).toEqual([404, 'Milestone not found'])
      expect(await refusal(call({ milestoneId: 'no-such-milestone' }, ctx(w.outsider)))).toEqual([404, 'Milestone not found'])
    }
  })
})

describe('released @SC-2428', () => {
  it('it does not change, takes no more tasks and compares nothing; what is in it stays; reopened, all of it is back', async () => {
    const w = await world()
    await w.on(w.bread.id, w.day.id)
    await updateTaskPlan({ taskId: w.bread.id, planFinish: '2027-06-01' }, ctx(w.owner))
    const page = () => getMilestoneByKey({ milestoneKey: w.key }, ctx(w.baker))
    expect((await page()).tasks.ungrouped[0]!.atRisk).toBe('Due 31 days after Opening day')
    await releaseMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    expect(await page()).toMatchObject({ releasedBy: { name: 'Bram' }, tasks: { ungrouped: [{ title: 'Choose the bread', atRisk: null, mayTakeOff: false }] } })
    const refused = [
      () => updateMilestone({ milestoneId: w.day.id, name: 'Other' }, ctx(w.baker)), () => deleteMilestone({ milestoneId: w.day.id }, ctx(w.baker)),
      () => releaseMilestone({ milestoneId: w.day.id }, ctx(w.baker)), () => takeOffMilestone({ milestoneId: w.day.id, taskId: w.bread.id }, ctx(w.baker)),
      () => w.on(w.oven.id, w.day.id), () => createTask({ projectId: w.bakery.id, title: 'New', milestoneId: w.day.id } as never, ctx(w.baker)),
    ]
    for (const call of refused) expect((await refusal(call()))?.[0]).toBe(409)
    expect(await prisma.milestone.findUnique({ where: { id: w.day.id } })).toMatchObject({ name: 'Opening day' })
    expect((await row(w.bread.id)).milestoneId).toBe(w.day.id)
    await reopenMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    expect(await page()).toMatchObject({ releasedAt: null, releasedBy: null, tasks: { ungrouped: [{ atRisk: 'Due 31 days after Opening day' }] } })
    expect((await refusal(reopenMilestone({ milestoneId: w.day.id }, ctx(w.baker))))?.[0]).toBe(409)
  })

  it("lets none go from a task's own side either, until it is reopened", async () => {
    const w = await world()
    await w.on(w.bread.id, w.day.id)
    await releaseMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    await w.on(w.bread.id, w.day.id, w.baker)
    expect(await refusal(w.on(w.bread.id, null, w.baker))).toEqual([409, expect.stringContaining('Reopen Opening day first.')])
    expect((await row(w.bread.id)).milestoneId).toBe(w.day.id)
    await reopenMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    await w.on(w.bread.id, null, w.baker)
    expect((await row(w.bread.id)).milestoneId).toBeNull()
  })
})

describe('taking tasks off a milestone @SC-2428', () => {
  it("its planner takes off one they see, and by person those they can't; both sides' Activity says who", async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    await w.on(w.bread.id, w.day.id)
    expect(await getMilestoneOutOfSight({ milestoneId: w.day.id }, ctx(w.baker))).toEqual({ mayRemove: true, addedBy: [{ addedBy: w.owner.id, userId: w.owner.id, name: 'Olive', count: 2, removable: true }] })
    expect((await refusal(takeOffMilestone({ milestoneId: w.day.id, taskId: w.oven.id }, ctx(w.baker))))).toEqual([404, 'Task not found. Nothing was changed.'])
    expect(await takeOffMilestone({ milestoneId: w.day.id, addedBy: w.owner.id }, ctx(w.baker))).toEqual({ taken: 1 })
    expect([(await row(w.oven.id)).milestoneId, (await row(w.bread.id)).milestoneId]).toEqual([null, w.day.id])
    expect(await takeOffMilestone({ milestoneId: w.day.id, taskId: w.bread.id }, ctx(w.baker))).toEqual({ taken: 1 })
    expect((await refusal(takeOffMilestone({ milestoneId: w.day.id, taskId: w.bread.id }, ctx(w.baker))))?.[0]).toBe(409)
    const theirs = await getTaskActivity({ taskId: w.oven.id }, ctx(w.owner))
    expect(theirs[0]).toMatchObject({ kind: 'EDITED', name: 'Bram', detail: { fields: ['milestoneId'] } })
    expect(JSON.stringify(theirs)).not.toContain(w.day.id)
    expect((await getMilestoneActivity({ milestoneId: w.day.id }, ctx(w.baker))).rows.map(a => [a.kind, a.name, a.task?.title ?? null])).toEqual([
      ['TASK_TAKEN_OFF', 'You', 'Choose the bread'], ['TASK_TAKEN_OFF', 'You', null], ['TASK_ADDED', 'Olive', 'Choose the bread'], ['TASK_ADDED', 'Olive', null],
    ])
  })

  it('needs a planner of the milestone, and deleting it leaves its tasks where they are', async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
    for (const call of [() => takeOffMilestone({ milestoneId: w.day.id, addedBy: w.owner.id }, ctx(w.outsider)), () => deleteMilestone({ milestoneId: w.day.id }, ctx(w.outsider))]) {
      expect((await refusal(call()))?.[0]).toBe(403)
    }
    await deleteMilestone({ milestoneId: w.day.id }, ctx(w.baker))
    expect(await row(w.oven.id)).toMatchObject({ milestoneId: null, projectId: w.ovens.id })
  })
})

describe("the agent's tools @SC-2401", () => {
  it("a run in a project is told nothing of a milestone elsewhere, others its name, and its key where they reach it; a run puts a task on its own project's alone @A12", async () => {
    const w = await world()
    await w.on(w.oven.id, w.day.id)
    const agent = await createAgent()
    await chatSession(w.owner.id, agent.id)
    const run = runCtx(w.ovens.id, { taskId: w.oven.id })
    expect((await getTaskDetailsOp(run, { taskId: w.oven.id })).milestone).toBeNull()
    const limited = { kind: 'connection', connection: { connectionId: 'c', userId: w.owner.id, role: 'MEMBER', groups: new Set(), projectIds: [w.ovens.id] } } as unknown as CallerContext
    expect((await getTaskDetailsOp(limited, { taskId: w.oven.id })).milestone).toEqual({ name: 'Opening day', date: '2027-05-01', released: false })
    expect((await getTaskDetailsOp(chatCtx(w.owner.id), { taskId: w.oven.id })).milestone).toMatchObject({ milestoneId: w.day.id, key: w.key })
    await expect(updateTaskOp(run, { taskId: w.brick.id, milestoneId: w.day.id })).rejects.toThrow('Milestone not found. Nothing was changed.')
    await expect(createTaskOp(run, { projectId: w.ovens.id, title: 'New', milestoneId: w.day.id })).rejects.toThrow('Milestone not found')
    expect(await prisma.task.count({ where: { title: 'New' } })).toBe(0)
    await updateTaskOp(chatCtx(w.owner.id), { taskId: w.brick.id, milestoneId: w.key })
    expect((await row(w.brick.id)).milestoneId).toBe(w.day.id)
    const own = runCtx(w.bakery.id, { taskId: w.bread.id })
    const listed = await listMilestonesOp(own, { projectId: w.bakery.id })
    expect(listed.milestones[0]).toMatchObject({ key: w.key, tasks: [], tasksOutOfSight: 2 })
  })
})
