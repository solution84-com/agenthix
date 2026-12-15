/** A task's parent: any task, in any project, under one lock; who may set it and take it off; and what a refusal says (RM10, RM13, A14 to A16). */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => ({ triggerSnapshotPush: vi.fn() }))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))

import { updateTaskPlan } from '../../planOperations'
import { getTaskActivity } from '../../taskActivityQueries'
import { addSubtasks, takeOffSubtask } from '../parentOperations'
import { PARENT_NOT_FOUND, WOULD_BE_A_CIRCLE } from '../parent'

type Role = 'ADMIN' | 'MEMBER' | 'PLANNER' | 'VIEWER'
const as = (user: { id: string }) => ({ user }) as never
const refusal = (p: Promise<unknown>) => p.then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message] as const)
const parentIdOf = async (id: string) => (await prisma.task.findUniqueOrThrow({ where: { id } })).parentId

/** Two private projects and a person with a role in each, or none. */
async function two(inGrow: Role | null, inShop: Role | null, [growKey, shopKey] = ['GROW', 'SHOP']) {
  const owner = await createUserWithRole('MEMBER', { displayName: 'Olive' })
  const person = await createUserWithRole('MEMBER', { displayName: 'Sam' })
  const [grow, shop] = [await createProject({ accessLevel: 'PRIVATE', key: growKey }), await createProject({ accessLevel: 'PRIVATE', key: shopKey })]
  for (const p of [grow, shop]) await joinProjectAs(p.id, owner.id, 'ADMIN')
  if (inGrow) await joinProjectAs(grow.id, person.id, inGrow)
  if (inShop) await joinProjectAs(shop.id, person.id, inShop)
  let number = 0
  const task = (project: { id: string }, title: string, data: Record<string, unknown> = {}) =>
    createTestTask({ data: { projectId: project.id, number: ++number, title, onBehalfOfUserId: owner.id, ...data } })
  return { owner, person, grow, shop, task }
}

describe('putting a task under another @SC-2408', () => {
  it('any type, in any project, to any depth, for who plans the task and sees the parent', async () => {
    const w = await two('VIEWER', 'PLANNER')
    const [initiative, epic, task] = [await w.task(w.grow, 'Pay in three'), await w.task(w.shop, 'Instalments', { epic: true }), await w.task(w.shop, 'Show the dates')]
    await updateTaskPlan({ taskId: epic.id, parentId: initiative.id }, as(w.person))
    await updateTaskPlan({ taskId: task.id, parentId: epic.id }, as(w.person))
    expect([await parentIdOf(epic.id), await parentIdOf(task.id)]).toEqual([initiative.id, epic.id])
  })

  it('is refused to a Viewer of its project, whatever they are in the parent’s', async () => {
    const w = await two('ADMIN', 'VIEWER')
    const [parent, task] = [await w.task(w.grow, 'Pay in three'), await w.task(w.shop, 'Instalments')]
    expect((await refusal(updateTaskPlan({ taskId: task.id, parentId: parent.id }, as(w.person))))![0]).toBe(403)
    expect((await refusal(addSubtasks({ taskId: parent.id, subtaskIds: [task.id] }, as(w.person))))![0]).toBe(403)
    expect(await parentIdOf(task.id)).toBeNull()
  })

  it('a parent they can’t open and one that isn’t there are refused in the same words @AS8', async () => {
    const w = await two(null, 'ADMIN')
    const [hidden, task] = [await w.task(w.grow, 'Pay in three'), await w.task(w.shop, 'Instalments')]
    const asked = async (parentId: string) => refusal(updateTaskPlan({ taskId: task.id, parentId }, as(w.person)))
    expect(await asked(hidden.id)).toEqual([404, PARENT_NOT_FOUND])
    expect(await asked('nothing-here')).toEqual(await asked(hidden.id))
    const add = async (taskId: string) => refusal(addSubtasks({ taskId, subtaskIds: [task.id] }, as(w.person)))
    expect(await add('nothing-here')).toEqual(await add(hidden.id))
  })

  it('leaves the rest of the plan as it was when the parent is refused', async () => {
    const w = await two(null, 'ADMIN')
    const [hidden, task] = [await w.task(w.grow, 'Pay in three'), await w.task(w.shop, 'Instalments')]
    await refusal(updateTaskPlan({ taskId: task.id, planFinish: '2027-03-01', parentId: hidden.id }, as(w.person)))
    expect(await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ planFinish: null, parentId: null })
  })
})

describe('no circle @AS9 @SC-2409', () => {
  it('under itself, or under one beneath it however far, with nothing named', async () => {
    const w = await two('ADMIN', null)
    // Top, then one in a project the person can't see, then one they can.
    const top = await w.task(w.grow, 'Top')
    const hidden = await w.task(w.shop, 'Secret supplier', { parentId: top.id })
    const low = await w.task(w.grow, 'Low', { parentId: hidden.id })
    for (const parentId of [top.id, low.id]) {
      const said = await refusal(updateTaskPlan({ taskId: top.id, parentId }, as(w.person)))
      expect(said).toEqual([409, WOULD_BE_A_CIRCLE])
      expect(said![1]).not.toMatch(/Secret|SHOP|GROW|Low|Top/)
    }
    expect(await parentIdOf(top.id)).toBeNull()
  })

  it('two changes at once, each harmless, can’t close one', async () => {
    const w = await two('ADMIN', null)
    for (let i = 0; i < 10; i++) {
      const [a, b] = [await w.task(w.grow, 'A'), await w.task(w.grow, 'B')]
      const said = await Promise.all([refusal(updateTaskPlan({ taskId: a.id, parentId: b.id }, as(w.person))), refusal(updateTaskPlan({ taskId: b.id, parentId: a.id }, as(w.person)))])
      expect(said.filter(s => s === null)).toHaveLength(1)
      expect(said.filter(s => s !== null)).toEqual([[409, WOULD_BE_A_CIRCLE]])
      expect([await parentIdOf(a.id), await parentIdOf(b.id)].filter(p => p !== null)).toHaveLength(1)
    }
  })

  it('a circle written by hand is refused against, not looped over', async () => {
    const w = await two('ADMIN', null)
    const [a, b, c] = [await w.task(w.grow, 'A'), await w.task(w.grow, 'B'), await w.task(w.grow, 'C')]
    await prisma.task.update({ where: { id: a.id }, data: { parentId: b.id } })
    await prisma.task.update({ where: { id: b.id }, data: { parentId: a.id } })
    await updateTaskPlan({ taskId: c.id, parentId: a.id }, as(w.person))
    expect(await parentIdOf(c.id)).toBe(a.id)
    await updateTaskPlan({ taskId: a.id, parentId: null }, as(w.person))
    expect(await parentIdOf(a.id)).toBeNull()
  })
})

describe('adding several @SC-2410', () => {
  it('moves each here from where it was, and leaves alone one already here', async () => {
    const w = await two('PLANNER', 'PLANNER')
    const [from, to] = [await w.task(w.grow, 'From'), await w.task(w.grow, 'To')]
    const [a, b, c] = [await w.task(w.shop, 'A', { parentId: from.id }), await w.task(w.grow, 'B'), await w.task(w.shop, 'C', { parentId: to.id })]
    expect(await addSubtasks({ taskId: to.id, subtaskIds: [a.id, b.id, c.id, a.id] }, as(w.person))).toEqual({ added: 2 })
    expect(await Promise.all([a, b, c].map(t => parentIdOf(t.id)))).toEqual([to.id, to.id, to.id])
  })

  it('all of them or none: one that would make a circle, or isn’t theirs to plan, stops the rest', async () => {
    const w = await two('ADMIN', 'VIEWER')
    const top = await w.task(w.grow, 'Top')
    const [here, fine, seen] = [await w.task(w.grow, 'Here', { parentId: top.id }), await w.task(w.grow, 'Fine'), await w.task(w.shop, 'Seen')]
    expect(await refusal(addSubtasks({ taskId: here.id, subtaskIds: [fine.id, top.id] }, as(w.person)))).toEqual([409, WOULD_BE_A_CIRCLE])
    expect((await refusal(addSubtasks({ taskId: here.id, subtaskIds: [fine.id, seen.id] }, as(w.person))))![0]).toBe(403)
    expect((await refusal(addSubtasks({ taskId: here.id, subtaskIds: [fine.id, 'nothing-here'] }, as(w.person))))![0]).toBe(404)
    expect(await parentIdOf(fine.id)).toBeNull()
  })
})

describe('taking one off, from either side @SC-2411', () => {
  it.each([['PLANNER', 'VIEWER'], ['VIEWER', 'PLANNER']] as const)('%s of the parent’s project and %s of the subtask’s', async (inGrow, inShop) => {
    const w = await two(inGrow, inShop)
    const parent = await w.task(w.grow, 'Pay in three')
    const sub = await w.task(w.shop, 'Instalments', { parentId: parent.id })
    expect(await takeOffSubtask({ taskId: parent.id, subtaskId: sub.id }, as(w.person))).toEqual({ taken: 1 })
    expect(await parentIdOf(sub.id)).toBeNull()
    expect((await refusal(takeOffSubtask({ taskId: parent.id, subtaskId: sub.id }, as(w.person))))![0]).toBe(409)
  })

  it('who plans the subtask takes it off a parent they can’t open, and a Viewer of both takes off nothing', async () => {
    const w = await two(null, 'PLANNER')
    const parent = await w.task(w.grow, 'Pay in three')
    const sub = await w.task(w.shop, 'Instalments', { parentId: parent.id })
    await updateTaskPlan({ taskId: sub.id, parentId: null }, as(w.person))
    expect(await parentIdOf(sub.id)).toBeNull()

    const v = await two('VIEWER', 'VIEWER', ['PLAN', 'WORK'])
    const theirs = await v.task(v.grow, 'Pay in three')
    const kept = await v.task(v.shop, 'Instalments', { parentId: theirs.id })
    expect((await refusal(takeOffSubtask({ taskId: theirs.id, subtaskId: kept.id }, as(v.person))))![0]).toBe(403)
    expect(await parentIdOf(kept.id)).toBe(theirs.id)
  })

  it('what they can’t see, by who added it: only what that person put here, and only for who plans here', async () => {
    const w = await two('PLANNER', null)
    const parent = await w.task(w.grow, 'Pay in three')
    const mia = await createUserWithRole('MEMBER', { displayName: 'Mia' })
    for (const p of [w.grow, w.shop]) await joinProjectAs(p.id, mia.id, 'ADMIN')
    const [byOlive, byMia, seen] = [await w.task(w.shop, 'A'), await w.task(w.shop, 'B'), await w.task(w.grow, 'C')]
    await addSubtasks({ taskId: parent.id, subtaskIds: [byOlive.id, seen.id] }, as(w.owner))
    await addSubtasks({ taskId: parent.id, subtaskIds: [byMia.id] }, as(mia))

    expect(await takeOffSubtask({ taskId: parent.id, addedBy: w.owner.id }, as(w.person))).toEqual({ taken: 1 })
    expect(await Promise.all([byOlive, byMia, seen].map(t => parentIdOf(t.id)))).toEqual([null, parent.id, parent.id])
    // One they can't see is as one that isn't there, named by its id.
    expect((await refusal(takeOffSubtask({ taskId: parent.id, subtaskId: byMia.id }, as(w.person))))![0]).toBe(404)
    await prisma.projectMember.updateMany({ where: { projectId: w.grow.id, userId: w.person.id }, data: { role: 'VIEWER' } })
    expect((await refusal(takeOffSubtask({ taskId: parent.id, addedBy: mia.id }, as(w.person))))![0]).toBe(403)
    expect(await parentIdOf(byMia.id)).toBe(parent.id)
  })

  it('both sides’ Activity says who did it, and neither names the other @AS7', async () => {
    const w = await two('PLANNER', 'PLANNER')
    const parent = await w.task(w.grow, 'Pay in three')
    const sub = await w.task(w.shop, 'Instalments')
    await addSubtasks({ taskId: parent.id, subtaskIds: [sub.id] }, as(w.person))
    await takeOffSubtask({ taskId: parent.id, subtaskId: sub.id }, as(w.person))
    for (const [task, field, other] of [[parent, 'subtasks', 'Instalments'], [sub, 'parentId', 'Pay in three']] as const) {
      const lines = await getTaskActivity({ taskId: task.id }, as(w.owner))
      expect(lines.map(l => [l.kind, l.name, l.detail])).toEqual([['EDITED', 'Sam', { fields: [field] }], ['EDITED', 'Sam', { fields: [field] }]])
      expect(JSON.stringify(lines)).not.toContain(other)
      // Someone who sees only the plan reads the same lines.
      await prisma.projectMember.updateMany({ where: { userId: w.owner.id }, data: { role: 'VIEWER' } })
      expect(await getTaskActivity({ taskId: task.id }, as(w.owner))).toHaveLength(2)
      await prisma.projectMember.updateMany({ where: { userId: w.owner.id }, data: { role: 'ADMIN' } })
    }
  })
})

describe('what a parent doesn’t do @SC-2412', () => {
  it('deleting it leaves its subtasks in their projects, under nothing; archiving it changes none of them', async () => {
    const w = await two('ADMIN', 'ADMIN')
    const parent = await w.task(w.grow, 'Pay in three')
    const sub = await w.task(w.shop, 'Instalments', { parentId: parent.id })
    await prisma.task.update({ where: { id: parent.id }, data: { archived: true } })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: sub.id } })).toMatchObject({ parentId: parent.id, archived: false })
    await prisma.task.delete({ where: { id: parent.id } })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: sub.id } })).toMatchObject({ parentId: null, projectId: w.shop.id, archived: false })
  })
})
