/** What a plan takes and doesn't as it changes: from a closed project, as a milestone is released, and while something is deleted (RD11; records.md RM10). */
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
import { createTaskOp, updateTaskOp } from '../../../server/controlplane/taskWriteOps'
import type { CallerContext } from '../../../server/controlplane/types'
import { ctx } from '../../__tests__/projectsHarness'
import { createTask } from '../../actions'
import { deletePlannedTask } from '../../deletePlannedTask'
import { updateTaskPlan } from '../../planOperations'
import { originByPerson } from '../../taskOnBehalfOf'
import { setTaskPlan } from '../../taskPlanService'
import { createTask as createTaskRecord } from '../../taskService'
import { changeBlockers, type CheckedBlockerId } from '../blockers'
import { findTasks } from '../findTasks'
import { deleteMilestone, releaseMilestone, takeOffMilestone } from '../milestoneOperations'
import { getMilestoneByKey } from '../milestoneReads'
import { checkedMilestone } from '../milestones'
import { addSubtasks, takeOffSubtask } from '../parentOperations'
import { planWorld, refusal } from './planWorld'

const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })
const connection = (userId: string) =>
  ({ kind: 'connection', connection: { connectionId: 'c', userId, role: 'MEMBER', groups: new Set(), projectIds: null } }) as unknown as CallerContext
const close = (projectId: string) => prisma.project.update({ where: { id: projectId }, data: { closedAt: new Date() } })

describe('a closed project @SC-2421', () => {
  async function closed() {
    const w = await planWorld()
    const day = await w.milestone(w.ovens.id, 'Old day'), top = await w.task(w.ovens.id, 'Old top')
    const [bread, already] = [await w.task(w.bakery.id, 'Bread'), await w.task(w.bakery.id, 'Already there', { parentId: top.id, milestoneId: day.id })]
    await close(w.ovens.id)
    return { ...w, day, top, bread, already, key: `OVEN-${top.number}`, dayKey: `OVEN-${day.number}` }
  }

  it('takes nothing new on its milestones or under its tasks, by the page or a tool, and nothing is made or written', async () => {
    const w = await closed()
    const me = ctx(w.owner), tool = connection(w.owner.id)
    const onIt = /is in a closed project, so it takes no more tasks/, under = /in a closed project, so nothing new goes under it/
    for (const [call, says] of [
      [() => updateTaskPlan({ taskId: w.bread.id, milestoneId: w.day.id }, me), onIt], [() => updateTaskPlan({ taskId: w.bread.id, parentId: w.top.id }, me), under],
      [() => addSubtasks({ taskId: w.top.id, subtaskIds: [w.bread.id] }, me), under],
      [() => createTask({ projectId: w.bakery.id, title: 'New', milestoneId: w.day.id } as never, me), onIt], [() => createTask({ projectId: w.bakery.id, title: 'New', parentId: w.top.id } as never, me), under],
    ] as const) {
      const said = await refusal(call())
      expect(said?.[0]).toBe(409)
      expect(said?.[1]).toMatch(says)
    }
    for (const [call, says] of [
      [() => updateTaskOp(tool, { taskId: w.bread.id, milestoneId: w.dayKey }), onIt], [() => updateTaskOp(tool, { taskId: w.bread.id, parent: w.key }), under],
      [() => createTaskOp(tool, { projectId: w.bakery.id, title: 'New', parent: w.key }), under],
    ] as const) await expect(call()).rejects.toMatchObject({ code: 'conflict', message: expect.stringMatching(says) })
    expect(await row(w.bread.id)).toMatchObject({ parentId: null, milestoneId: null })
    expect([await prisma.task.count({ where: { title: 'New' } }), await prisma.milestoneActivity.count(), await prisma.taskActivity.count()]).toEqual([0, 0, 0])
    expect((await findTasks({ as: 'parent', taskId: w.bread.id }, me)).map(t => t.title)).toEqual(['Already there'])
  })

  it("keeps what is there, and lets it be taken off", async () => {
    const w = await closed()
    const me = ctx(w.owner)
    await updateTaskPlan({ taskId: w.already.id, parentId: w.top.id, milestoneId: w.day.id, planFinish: '2027-04-01' }, me)
    expect(await row(w.already.id)).toMatchObject({ parentId: w.top.id, milestoneId: w.day.id })
    await updateTaskPlan({ taskId: w.already.id, milestoneId: null }, me)
    expect(await takeOffSubtask({ taskId: w.top.id, subtaskId: w.already.id }, me)).toEqual({ taken: 1 })
    expect(await row(w.already.id)).toMatchObject({ parentId: null, milestoneId: null })
  })
})

describe('a released milestone @SC-2421', () => {
  it('takes no task that was on its way as it was released, put on it or made on it', async () => {
    const w = await planWorld()
    const day = await w.milestone(w.bakery.id, 'Opening day')
    const bread = await w.task(w.bakery.id, 'Bread')
    const asked = (await checkedMilestone(day.id, async () => true, bread.id))!
    await releaseMilestone({ milestoneId: day.id }, ctx(w.baker))
    const made = createTaskRecord({ projectId: w.bakery.id, title: 'New', milestoneId: asked, origin: originByPerson(w.baker.id) })
    for (const call of [setTaskPlan(bread.id, { milestoneId: asked }, null), made]) expect((await refusal(call))?.[0]).toBe(409)
    expect((await row(bread.id)).milestoneId).toBeNull()
    expect(await prisma.task.count({ where: { title: 'New' } })).toBe(0)
  })

  it('is still inherited: a task put under one that is on it counts in it', async () => {
    const w = await planWorld()
    const day = await w.milestone(w.bakery.id, 'Opening day', { releasedAt: new Date() })
    const top = await w.task(w.bakery.id, 'Open the shop', { milestoneId: day.id }), bread = await w.task(w.bakery.id, 'Bread')
    await updateTaskPlan({ taskId: bread.id, parentId: top.id }, ctx(w.baker))
    expect((await getMilestoneByKey({ milestoneKey: `BAKE-${day.number}` }, ctx(w.baker))).progress.total).toBe(2)
  })
})

describe('deleted while others plan @SC-2422', () => {
  /** How each call ended that ended in anything but an answer or a refusal in words. */
  const failures = async (calls: Promise<unknown>[]) => (await Promise.allSettled(calls)).flatMap(r =>
    (r.status === 'rejected' && typeof (r.reason as { statusCode?: number }).statusCode !== 'number' ? [String((r.reason as Error).message).slice(-200)] : []))
  const four = [0, 1, 2, 3]

  it('a milestone: every call ends in an answer, and no task is left on what is gone', async () => {
    const w = await planWorld()
    const found: string[] = []
    for (let round = 0; round < 12; round++) {
      const day = await w.milestone(w.bakery.id, `Day ${round}`)
      const tasks = await Promise.all(four.map(n => w.task(w.bakery.id, `T${round}${n}`, { milestoneId: n < 3 ? day.id : null })))
      found.push(...await failures([
        ...tasks.map((t, n) => (n === 2 ? takeOffMilestone({ milestoneId: day.id, taskId: t.id }, ctx(w.baker)) : updateTaskPlan({ taskId: t.id, milestoneId: n < 2 ? null : day.id }, ctx(w.baker)))),
        deleteMilestone({ milestoneId: day.id }, ctx(w.baker)),
      ]))
      expect(await prisma.milestone.count({ where: { id: day.id } })).toBe(0)
    }
    expect(found).toEqual([])
    expect(await prisma.task.count({ where: { milestoneId: { not: null } } })).toBe(0)
  })

  it('a parent, or a task waited on: the same', async () => {
    const w = await planWorld()
    const found: string[] = []
    for (let round = 0; round < 12; round++) {
      const top = await w.task(w.bakery.id, `Top ${round}`)
      const tasks = await Promise.all(four.map(n => w.task(w.bakery.id, `S${round}${n}`, { parentId: n < 2 ? top.id : null })))
      found.push(...await failures([
        ...tasks.map((t, n) => updateTaskPlan({ taskId: t.id, parentId: n < 2 ? null : top.id }, ctx(w.owner))),
        addSubtasks({ taskId: top.id, subtaskIds: tasks.slice(2).map(t => t.id) }, ctx(w.owner)),
        changeBlockers(tasks[3]!.id, { add: [top.id as CheckedBlockerId] }, null), deletePlannedTask(top.id), deletePlannedTask(top.id),
      ]))
      expect(await prisma.task.count({ where: { id: top.id } })).toBe(0)
    }
    expect(found).toEqual([])
    expect(await prisma.task.count({ where: { parentId: { not: null } } })).toBe(0)
  })
})
