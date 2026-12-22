/**
 * list_tasks read page by page as each kind of caller: a Viewer and a Planner see every task of the project on every
 * page and nothing of what its agents are doing; someone who does not see the project, and a connection limited to
 * other projects, are refused on a later page as on the first; archived tasks are on no page unless asked for, and
 * with `includeArchived` are paged in the same order, each once, the total counting them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../test/db'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import * as taskOps from '../taskOps'
import { RANK_ORDER } from '../../../projects/boardCardService'
import { createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'
import { seedWorld, connCtx, runCtx, expectForbidden, type World } from './controlPlaneFixtures'
import type { CallerContext } from '../types'

const MANY = 60
const PAGE = 10
let w: World
let viewer: { id: string }
let planner: { id: string }
let other: { id: string }

beforeEach(async () => {
  w = await seedWorld()
  viewer = await createUserWithRole('MEMBER')
  planner = await createUserWithRole('MEMBER')
  await joinProjectAs(w.project.id, viewer.id, 'VIEWER')
  await joinProjectAs(w.project.id, planner.id, 'PLANNER')
  // Every task is being run by an agent, so a page that leaked the work would show it; every sixth is archived.
  await prisma.task.createMany({
    data: Array.from({ length: MANY }, (_, i) => ({
      title: `Task ${i}`, projectId: w.project.id, number: i + 2, onBehalfOfUserId: w.member.id, assignedAgentId: w.agentId,
      rank: `r${String(Math.floor((MANY - i) / 2)).padStart(4, '0')}`, executionState: 'RUNNING' as const, archived: i % 6 === 0,
    })),
  })
  // Another project's tasks, which no page of this one may carry.
  other = await createProject({ accessLevel: 'PRIVATE' })
  await createTestTask({ data: { title: 'Elsewhere', projectId: other.id, number: 1, onBehalfOfUserId: w.member.id, executionState: 'RUNNING' } })
})

type Args = Omit<Parameters<typeof taskOps.listTasksOp>[1], 'projectId' | 'cursor' | 'limit'>
type Page = Awaited<ReturnType<typeof taskOps.listTasksOp>>

async function readAll(ctx: CallerContext, args: Args = {}) {
  const pages: Page[] = []
  let cursor: string | undefined
  do {
    const page = await taskOps.listTasksOp(ctx, { projectId: w.project.id, limit: PAGE, ...args, ...(cursor ? { cursor } : {}) })
    pages.push(page)
    cursor = page.nextCursor ?? undefined
  } while (cursor && pages.length < 20)
  return pages
}

const idsOf = (pages: Page[]) => pages.flatMap(p => p.tasks.map(t => t.taskId))
const inOrder = async (archived: boolean | undefined) =>
  (await prisma.task.findMany({
    where: { projectId: w.project.id, ...(archived === undefined ? {} : { archived }) }, orderBy: RANK_ORDER, select: { id: true },
  })).map(t => t.id)

describe('list_tasks pages as a Viewer and a Planner @SC-2547', () => {
  it('shows a person who runs the project what its agents are doing on every page, which the others below must not see', async () => {
    const pages = await readAll(connCtx(w.member.id))
    expect(idsOf(pages)).toEqual(await inOrder(false))
    expect(pages.flatMap(p => p.tasks.map(t => t.executionState))).toContain('RUNNING')
  })

  it.each([['a Viewer', () => viewer], ['a Planner', () => planner]])('gives %s every task of the project once, in its order, and none of the work', async (_who, person) => {
    const pages = await readAll(connCtx(person().id))
    const expected = await inOrder(false)
    expect(pages.length).toBeGreaterThan(3)
    expect(idsOf(pages)).toEqual(expected)
    expect(new Set(idsOf(pages)).size).toBe(expected.length)
    expect(pages.every(p => p.total === expected.length)).toBe(true)
    expect(pages.at(-1)!.nextCursor).toBeNull()
    for (const task of pages.flatMap(p => p.tasks)) expect(task.executionState).toBeNull()
    expect(pages[1]!.note).toMatch(new RegExp(`^Tasks 11 to 20 of ${expected.length}`))
  })

  it.each([['a Viewer', () => viewer], ['a Planner', () => planner]])('refuses %s a list by execution state, on a later page too, since it is what agents are doing', async (_who, person) => {
    const ctx = connCtx(person().id)
    const first = await taskOps.listTasksOp(ctx, { projectId: w.project.id, limit: PAGE })
    const err = await expectForbidden(taskOps.listTasksOp(ctx, { projectId: w.project.id, executionState: 'RUNNING', limit: PAGE }))
    expect(err.message).toMatch(/executionState needs the Member or Admin role/)
    await expectForbidden(taskOps.listTasksOp(ctx, { projectId: w.project.id, executionState: 'RUNNING', cursor: first.nextCursor! }))
  })

  it('gives a Viewer the archived tasks too, paged in the same order, still with none of the work', async () => {
    const pages = await readAll(connCtx(viewer.id), { includeArchived: true })
    expect(idsOf(pages)).toEqual(await inOrder(undefined))
    for (const task of pages.flatMap(p => p.tasks)) expect(task.executionState).toBeNull()
  })
})

describe('list_tasks pages for a caller who may not read the project @SC-2547', () => {
  it('refuses someone the project is private to a later page it was given a cursor for, answering no task', async () => {
    const first = await taskOps.listTasksOp(connCtx(w.member.id), { projectId: w.project.id, limit: PAGE })
    expect(first.nextCursor).toEqual(expect.any(String))
    for (const cursor of [undefined, first.nextCursor!]) {
      const err = await expectForbidden(taskOps.listTasksOp(connCtx(w.outsider.id), { projectId: w.project.id, limit: PAGE, ...(cursor ? { cursor } : {}) }))
      expect(err.message).toMatch(/requires membership of this project/)
    }
  })

  it('refuses a connection limited to other projects, on every page', async () => {
    const first = await taskOps.listTasksOp(connCtx(w.member.id), { projectId: w.project.id, limit: PAGE })
    for (const cursor of [undefined, first.nextCursor!]) {
      const err = await expectForbidden(taskOps.listTasksOp(connCtx(w.member.id, { projectIds: [other.id] }), { projectId: w.project.id, limit: PAGE, ...(cursor ? { cursor } : {}) }))
      expect(err.message).toMatch(/not limited to/)
    }
  })

  it('pages a connection limited to this project, as the person would', async () => {
    const pages = await readAll(connCtx(w.member.id, { projectIds: [w.project.id] }))
    expect(idsOf(pages)).toEqual(await inOrder(false))
  })

  it('gives a run confined to the project its tasks and none of another one\'s', async () => {
    const pages = await readAll(runCtx(w.project.id))
    const elsewhere = await prisma.task.findMany({ where: { projectId: other.id }, select: { id: true } })
    expect(idsOf(pages)).toEqual(await inOrder(false))
    expect(idsOf(pages)).not.toContain(elsewhere[0]!.id)
  })
})

describe('list_tasks pages with includeArchived @SC-2547', () => {
  it('leaves archived tasks off every page unless asked, and pages them in the same order, each once, when asked', async () => {
    const archived = new Set((await prisma.task.findMany({ where: { projectId: w.project.id, archived: true }, select: { id: true } })).map(t => t.id))
    expect(archived.size).toBeGreaterThan(0)
    const without = await readAll(connCtx(w.member.id))
    expect(idsOf(without).some(id => archived.has(id))).toBe(false)
    expect(without.every(p => p.total === MANY + 1 - archived.size)).toBe(true)

    const withThem = await readAll(connCtx(w.member.id), { includeArchived: true })
    const expected = await inOrder(undefined)
    expect(idsOf(withThem)).toEqual(expected)
    expect(new Set(idsOf(withThem)).size).toBe(MANY + 1)
    expect(withThem.every(p => p.total === MANY + 1)).toBe(true)
    expect(withThem.map(p => p.tasks.length)).toEqual([...Array(Math.floor((MANY + 1) / PAGE)).fill(PAGE), (MANY + 1) % PAGE])
    expect(idsOf(withThem).filter(id => archived.has(id))).toHaveLength(archived.size)
  })

  it('counts only the archived tasks that match a filter, across pages', async () => {
    const archived = (await prisma.task.findMany({ where: { projectId: w.project.id, archived: true }, select: { id: true } })).map(t => t.id)
    const pages = await readAll(connCtx(w.member.id), { includeArchived: true, executionState: 'RUNNING' })
    const running = await prisma.task.findMany({ where: { projectId: w.project.id, executionState: 'RUNNING' }, orderBy: RANK_ORDER, select: { id: true } })
    expect(idsOf(pages)).toEqual(running.map(t => t.id))
    expect(archived.every(id => idsOf(pages).includes(id))).toBe(true)
    expect(pages.every(p => p.total === running.length)).toBe(true)
  })
})
