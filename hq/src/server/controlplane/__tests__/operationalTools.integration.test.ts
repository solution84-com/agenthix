/** Operational work through the tools: set, read and listed, under the caller's own rights. */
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
import { planWorld } from '../../../projects/planning/__tests__/planWorld'
import { getRoadmapOp } from '../roadmapOp'
import { listTasksOp } from '../taskListOp'
import { getTaskDetailsOp } from '../taskOps'
import { createTaskOp, updateTaskOp } from '../taskWriteOps'
import type { CallerContext } from '../types'

const connection = (userId: string, projectIds: string[] | null = null): CallerContext =>
  ({ kind: 'connection', connection: { id: 'c', userId, role: 'MEMBER', projectIds, groups: ['read', 'change_tasks'] } }) as never

describe('the task tools @SC-2608', () => {
  it('make a task operational, say whether it is by itself or from above, and end it', async () => {
    const w = await planWorld(), ctx = connection(w.owner.id), day = await w.milestone(w.bakery.id, 'Opening day')
    const { taskId } = await createTaskOp(ctx, { projectId: w.bakery.id, title: 'Patch', operational: true })
    const bug = await w.task(w.bakery.id, 'Bug', { parentId: taskId, number: 900 })
    const says = async (id: string) => { const d = await getTaskDetailsOp(ctx, { taskId: id }); return [d.operational, d.milestone?.name ?? null] }
    expect([await says(taskId), await says(bug.id)]).toEqual([['own', null], ['above', null]])
    await updateTaskOp(ctx, { taskId, milestoneId: day.id })
    expect([await says(taskId), await says(bug.id)]).toEqual([[null, 'Opening day'], [null, 'Opening day']])
    await updateTaskOp(ctx, { taskId: bug.id, operational: true })
    expect(await says(bug.id)).toEqual(['own', null])
    await updateTaskOp(ctx, { taskId: bug.id, operational: false })
    expect(await says(bug.id)).toEqual([null, 'Opening day'])
  })

  it('refuse operational with a milestone, and change and make nothing', async () => {
    const w = await planWorld(), ctx = connection(w.owner.id), day = await w.milestone(w.bakery.id, 'Opening day'), patch = await w.task(w.bakery.id, 'Patch')
    const both = { operational: true, milestoneId: day.id }
    await expect(updateTaskOp(ctx, { taskId: patch.id, title: 'Other', ...both })).rejects.toThrow('never both')
    await expect(createTaskOp(ctx, { projectId: w.bakery.id, title: 'New', ...both })).rejects.toThrow('never both')
    expect((await prisma.task.findMany({ select: { title: true, milestoneId: true, operationalSince: true } }))).toEqual([{ title: 'Patch', milestoneId: null, operationalSince: null }])
  })

  it('list only the operational, or only the others, those from above among them', async () => {
    const w = await planWorld(), ctx = connection(w.owner.id)
    const patch = await w.task(w.bakery.id, 'Patch', { operationalSince: new Date() })
    await w.task(w.bakery.id, 'Bug', { parentId: patch.id })
    await w.task(w.bakery.id, 'Door')
    const listed = async (operational?: boolean) => (await listTasksOp(ctx, { projectId: w.bakery.id, ...(operational === undefined ? {} : { operational }) })).tasks.map(t => [t.title, 'operational' in t])
    expect((await listed(true)).sort()).toEqual([['Bug', true], ['Patch', true]])
    expect(await listed(false)).toEqual([['Door', false]])
    expect((await listed()).sort()).toEqual([['Bug', true], ['Door', false], ['Patch', true]])
  })
})

describe('get_roadmap @SC-2608', () => {
  it('says how much is operational, since when, and a few of it, of the projects the caller reaches', async () => {
    const w = await planWorld()
    await w.task(w.bakery.id, 'Patch', { operationalSince: new Date('2026-12-01') })
    await w.task(w.vans.id, 'Secret van', { operationalSince: new Date('2026-11-01') })
    await w.task(w.bakery.id, 'Old patch', { operationalSince: new Date('2026-11-01'), state: 'DONE', doneAt: new Date(), archived: true })
    const one = { open: 1, done: 1, oldest: '2026-12-01', tasks: [{ title: 'Patch', operationalSince: '2026-12-01' }] }
    expect((await getRoadmapOp(connection(w.baker.id), {})).operational).toMatchObject(one)
    expect((await getRoadmapOp(connection(w.owner.id, [w.bakery.id]), {})).operational).toMatchObject(one)
    const byProduct = await getRoadmapOp(connection(w.owner.id), { groupBy: 'product' })
    expect([byProduct.operational, byProduct.products]).toMatchObject([{ open: 2, oldest: '2026-11-01' }, []])
    expect((await getRoadmapOp(connection(w.owner.id, [w.ovens.id]), {})).operational).toBeNull()
  })
})
