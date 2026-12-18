/**
 * The tools' reads past their page caps. list_tasks: a project with more tasks than one page holds is read to its last
 * task by following `nextCursor`, in the project's order (rank, ties by number, unranked last), with a filter on, each
 * task once. get_task_details: a task's comments past the newest page are read back by `commentsNextCursor`.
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
import { RANK_ORDER } from '../../../projects/boardCardService'
import { TASK_DETAILS_COMMENTS_MAX } from '../../../agents/taskCommentsForRun'
import { seedWorld, runCtx, type World } from './controlPlaneFixtures'

const MANY = 260
let w: World
beforeEach(async () => {
  w = await seedWorld()
  // Ranks shared by three tasks each, so the order needs its tie-break; every tenth unranked, so it needs nulls last.
  await prisma.task.createMany({
    data: Array.from({ length: MANY }, (_, i) => ({
      title: `Task ${i}`, projectId: w.project.id, number: i + 2, onBehalfOfUserId: w.member.id,
      rank: i % 10 === 0 ? null : `r${String(Math.floor((MANY - i) / 3)).padStart(4, '0')}`,
      state: i % 2 === 0 ? 'TODO' as const : 'BACKLOG' as const,
    })),
  })
})

type Args = Parameters<typeof taskOps.listTasksOp>[1]

async function readAll(args: Omit<Args, 'projectId' | 'cursor'>) {
  const pages: Array<Awaited<ReturnType<typeof taskOps.listTasksOp>>> = []
  let cursor: string | undefined
  do {
    const page = await taskOps.listTasksOp(runCtx(w.project.id), { projectId: w.project.id, ...args, ...(cursor ? { cursor } : {}) })
    pages.push(page)
    cursor = page.nextCursor ?? undefined
  } while (cursor && pages.length < 20)
  return pages
}

const inOrder = async (where: Record<string, unknown> = {}) =>
  (await prisma.task.findMany({ where: { projectId: w.project.id, archived: false, ...where }, orderBy: RANK_ORDER, select: { id: true } })).map(t => t.id)

describe('list_tasks pages @SC-2547', () => {
  it('reads a project past the cap to its last task, in its order, each task once', async () => {
    const pages = await readAll({ limit: LIST_TASKS_MAX })
    expect(pages.map(p => p.tasks.length)).toEqual([LIST_TASKS_MAX, MANY + 1 - LIST_TASKS_MAX])
    expect(pages.flatMap(p => p.tasks.map(t => t.taskId))).toEqual(await inOrder())
    expect(pages.every(p => p.total === MANY + 1)).toBe(true)
    expect(pages[0]).toMatchObject({ nextCursor: expect.any(String), note: expect.stringMatching(/^Tasks 1 to 200 of 261.*nextCursor/) })
    expect(pages[1]).toMatchObject({ nextCursor: null, note: expect.stringMatching(/^Tasks 201 to 261 of 261/) })
  })

  it('pages with a filter on, the total and the note counting only what it matches', async () => {
    const pages = await readAll({ state: 'TODO', limit: 40 })
    const expected = await inOrder({ state: 'TODO' })
    expect(pages.flatMap(p => p.tasks.map(t => t.taskId))).toEqual(expected)
    expect(pages.at(-1)!.nextCursor).toBeNull()
    expect(pages.every(p => p.total === expected.length)).toBe(true)
    expect(pages[1]!.note).toMatch(new RegExp(`^Tasks 41 to 80 of ${expected.length}`))
  })

  it('answers no next page and no note when everything fits', async () => {
    const page = await taskOps.listTasksOp(runCtx(w.project.id), { projectId: w.project.id, state: 'TODO', limit: LIST_TASKS_MAX })
    expect(page.nextCursor).toBeNull()
    expect(page.note).toBeUndefined()
  })

  it('refuses a cursor it did not give', async () => {
    await expect(taskOps.listTasksOp(runCtx(w.project.id), { projectId: w.project.id, cursor: 'not-a-cursor' }))
      .rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/nextCursor/) })
  })
})

describe('get_task_details comments @SC-2547', () => {
  const COMMENTS = TASK_DETAILS_COMMENTS_MAX + 30
  beforeEach(async () => {
    // Two at each minute, so the order needs its tie-break.
    await prisma.taskComment.createMany({
      data: Array.from({ length: COMMENTS }, (_, i) => ({
        taskId: w.task.id, authorType: 'AGENT' as const, agentId: w.agentId, content: `Comment ${i}`,
        createdAt: new Date(Date.UTC(2026, 9, 7, 9, Math.floor(i / 2))),
      })),
    })
  })

  it('gives the newest page, oldest first, and reads the older ones back to the first, each once', async () => {
    const details = (cursor?: string) => taskOps.getTaskDetailsOp(runCtx(w.project.id), { taskId: w.task.id, ...(cursor ? { commentsCursor: cursor } : {}) })
    const first = await details()
    expect(first.comments).toHaveLength(TASK_DETAILS_COMMENTS_MAX)
    expect([`Comment ${COMMENTS - 2}`, `Comment ${COMMENTS - 1}`]).toContain(first.comments.at(-1)!.text)
    expect(first.commentsNextCursor).toEqual(expect.any(String))
    const older = await details(first.commentsNextCursor!)
    expect(older.commentsNextCursor).toBeNull()
    const all = [...older.comments, ...first.comments]
    expect(new Set(all.map(c => c.text)).size).toBe(COMMENTS)
    expect(all.map(c => c.at)).toEqual(all.map(c => c.at).sort())
  })

  it('answers no older page when every comment fits, and refuses a cursor it did not give', async () => {
    await prisma.taskComment.deleteMany({ where: { content: { not: 'Comment 0' } } })
    expect(await taskOps.getTaskDetailsOp(runCtx(w.project.id), { taskId: w.task.id })).toMatchObject({ commentsNextCursor: null })
    await expect(taskOps.getTaskDetailsOp(runCtx(w.project.id), { taskId: w.task.id, commentsCursor: 'nope' })).rejects.toMatchObject({ code: 'invalid' })
  })
})
