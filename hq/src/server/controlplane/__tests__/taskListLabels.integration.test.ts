/**
 * list_tasks and labels: each row carries the task's labels, and `label` keeps the tasks that have that one label,
 * matched exactly, so a load keyed by `gh:412` finds that task and no other, on any page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../test/db'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { LIST_TASKS_MAX } from '@agenthix/core'
import * as taskOps from '../taskOps'
import { seedWorld, runCtx, type World } from './controlPlaneFixtures'

let w: World
const list = (args: Omit<Parameters<typeof taskOps.listTasksOp>[1], 'projectId'>) =>
  taskOps.listTasksOp(runCtx(w.project.id), { projectId: w.project.id, ...args })

beforeEach(async () => {
  w = await seedWorld()
})

describe('list_tasks rows carry labels, and a label filter finds them @SC-2502', () => {
  it('gives each task its labels, an empty list for none', async () => {
    await prisma.task.update({ where: { id: w.task.id }, data: { labels: ['gh:412', 'bug'] } })
    const { tasks } = await list({})
    expect(tasks.find(t => t.taskId === w.task.id)!.labels).toEqual(['gh:412', 'bug'])
    expect(tasks.filter(t => t.taskId !== w.task.id).every(t => Array.isArray(t.labels))).toBe(true)
  })

  it('matches one label exactly: not part of one, not another case', async () => {
    await prisma.task.createMany({
      data: [['gh:412'], ['gh:4120'], ['gh:41'], ['GH:412'], ['bug', 'gh:412'], []].map((labels, i) => ({
        title: `Labelled ${i}`, projectId: w.project.id, number: 100 + i, onBehalfOfUserId: w.member.id, labels,
      })),
    })
    const { tasks, total } = await list({ label: 'gh:412' })
    expect(tasks.map(t => t.title).sort()).toEqual(['Labelled 0', 'Labelled 4'])
    expect(total).toBe(2)
    expect((await list({ label: 'nope' })).tasks).toEqual([])
  })

  it('pages past the cap with the filter on, each labelled task once, total counting only those', async () => {
    const MANY = LIST_TASKS_MAX + 40
    await prisma.task.createMany({
      data: Array.from({ length: MANY + 10 }, (_, i) => ({
        title: `Task ${i}`, projectId: w.project.id, number: i + 2, onBehalfOfUserId: w.member.id,
        labels: i < MANY ? ['import', `gh:${i}`] : ['other'],
      })),
    })
    const first = await list({ label: 'import', limit: LIST_TASKS_MAX })
    expect(first.tasks).toHaveLength(LIST_TASKS_MAX)
    expect(first.total).toBe(MANY)
    const second = await list({ label: 'import', limit: LIST_TASKS_MAX, cursor: first.nextCursor! })
    expect(second.nextCursor).toBeNull()
    const ids = [...first.tasks, ...second.tasks].map(t => t.taskId)
    expect(new Set(ids).size).toBe(MANY)
    expect([...first.tasks, ...second.tasks].every(t => t.labels.includes('import'))).toBe(true)
  })
})
