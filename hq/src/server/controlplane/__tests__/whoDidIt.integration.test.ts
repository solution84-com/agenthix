/** What a person's connection changes names it and them, in each history it reaches, and still does once it is renamed or gone. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../../test/db'
import { usernames } from '../../../projects/onBehalfOfOperations'
import { planWorld } from '../../../projects/planning/__tests__/planWorld'
import { getMilestoneActivity } from '../../../projects/planning/milestoneActivityRead'
import { getTaskComments } from '../../../projects/queries'
import { getTaskActivity } from '../../../projects/taskActivityQueries'
import { creatorOf } from '../../../projects/taskCreator'
import { queuedBy } from '../../../projects/taskOnBehalfOf'
import { createMilestoneOp } from '../planOps'
import { callerQueuer } from '../runOnBehalfOf'
import { addCommentOp } from '../taskOps'
import { createTaskOp, updateTaskOp } from '../taskWriteOps'
import { connCtx } from './controlPlaneFixtures'

const as = (user: { id: string }) => ({ user, entities: { TaskComment: prisma.taskComment } }) as never

describe('who did it, through a connection @SC-2664', () => {
  it("names it and its person on a task's history and comments and on a milestone's, to that person too", async () => {
    const w = await planWorld()
    const name = (await usernames([w.owner.id])).get(w.owner.id)
    const both = `Claude Code, for ${name}`
    const claude = connCtx(w.owner.id, { name: 'Claude Code' })

    const { taskId } = await createTaskOp(claude, { projectId: w.bakery.id, title: 'Bake' } as never) as { taskId: string }
    await updateTaskOp(claude, { taskId, title: 'Bake bread' } as never)
    await addCommentOp(claude, { taskId, content: 'Done.' })
    const { milestoneId } = await createMilestoneOp(claude, { projectId: w.bakery.id, name: 'Opening', date: '2027-05-01' }) as { milestoneId: string }

    for (const reader of [w.owner, w.baker]) {
      const rows = await getTaskActivity({ taskId }, as(reader))
      expect(rows.map(r => r.kind).sort()).toEqual(['COMMENTED', 'CREATED', 'EDITED'])
      expect(rows.map(r => [r.by, r.name])).toEqual(rows.map(() => ['person', both]))
      expect((await getTaskComments({ taskId }, as(reader)) as Array<{ userName: string }>).map(c => c.userName)).toEqual([both])
      expect((await getMilestoneActivity({ milestoneId }, as(reader))).rows.map(r => r.name)).toEqual([both])
    }
    expect(await creatorOf(taskId)).toEqual({ name: both, userId: w.owner.id, viaConnection: 'Claude Code' })
  })

  it("names it on a change of the task's model, and records none that changes nothing", async () => {
    const w = await planWorld()
    const task = await w.task(w.bakery.id, 'Bake')
    await prisma.task.update({ where: { id: task.id }, data: { modelChoice: 'provider-1/a-model' } })
    const claude = connCtx(w.owner.id, { name: 'Claude Code' })
    for (let i = 0; i < 2; i++) await updateTaskOp(claude, { taskId: task.id, modelChoice: null } as never)
    const edits = (await getTaskActivity({ taskId: task.id }, as(w.owner))).filter(r => r.kind === 'EDITED')
    expect(edits).toMatchObject([{ name: expect.stringContaining('Claude Code, for '), detail: { fields: ['modelChoice'] } }])
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).modelChoice).toBeNull()
  })

  it("leaves the person's own changes, and those made before, as theirs", async () => {
    const w = await planWorld()
    const task = await w.task(w.bakery.id, 'Sweep')
    await prisma.taskActivity.create({ data: { taskId: task.id, kind: 'EDITED', userId: w.owner.id, detail: { fields: ['title'] } } })
    expect((await getTaskActivity({ taskId: task.id }, as(w.owner))).find(r => r.kind === 'EDITED')?.name).toBe('You')
  })

  it('is kept with a queued task, and cleared when the person queues it themselves', () => {
    expect(queuedBy(callerQueuer(connCtx('ada', { name: 'Claude Code' })))).toMatchObject({ queuedByUserId: 'ada', queuedViaConnection: 'Claude Code' })
    expect(queuedBy({ kind: 'person', userId: 'ada' })).toMatchObject({ queuedByUserId: 'ada', queuedViaConnection: null })
  })
})
