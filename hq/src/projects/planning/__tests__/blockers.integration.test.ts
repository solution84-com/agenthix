/** What a task waits on: set and cleared by who plans it, across projects, and what each reader is shown of it (RM6, A14, A15). */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => ({ triggerSnapshotPush: vi.fn() }))

import { getTaskActivity } from '../../taskActivityQueries'
import { addTaskBlocker, getTaskBlockers, removeTaskBlocker } from '../blockerOperations'
import { BLOCKER_NOT_FOUND, WOULD_WAIT_ON_ITSELF } from '../blockers'

const as = (user: { id: string }) => ({ user }) as never
const refusal = (p: Promise<unknown>) => p.then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message] as const)

async function world() {
  const [owner, planner, viewer] = [await createUserWithRole('MEMBER', { displayName: 'Olive' }), await createUserWithRole('MEMBER'), await createUserWithRole('MEMBER')]
  const [grow, shop, hide] = [await createProject({ accessLevel: 'PRIVATE', key: 'GROW' }), await createProject({ accessLevel: 'PRIVATE', key: 'SHOP' }), await createProject({ accessLevel: 'PRIVATE', key: 'HIDE' })]
  for (const p of [grow, shop, hide]) await joinProjectAs(p.id, owner.id, 'ADMIN')
  await joinProjectAs(grow.id, planner.id, 'PLANNER')
  await joinProjectAs(shop.id, planner.id, 'VIEWER')
  await joinProjectAs(grow.id, viewer.id, 'VIEWER')
  let number = 0
  const task = (project: { id: string }, title: string) => createTestTask({ data: { projectId: project.id, number: ++number, title, onBehalfOfUserId: owner.id } })
  return { owner, planner, viewer, grow, shop, hide, task }
}

describe('what a task waits on @SC-2419', () => {
  it('who plans it sets one they can open, in any project; each reader is named what they can open and told how many more @AS7', async () => {
    const w = await world()
    const [task, seen, secret] = [await w.task(w.grow, 'Launch'), await w.task(w.shop, 'Instalments'), await w.task(w.hide, 'Secret supplier')]
    await addTaskBlocker({ taskId: task.id, blockedById: seen.id }, as(w.planner))
    await addTaskBlocker({ taskId: task.id, blockedById: secret.id }, as(w.owner))

    const planner = await getTaskBlockers({ taskId: task.id }, as(w.planner))
    expect(planner).toMatchObject({ blockers: [{ id: seen.id, key: `SHOP-${seen.number}`, title: 'Instalments', state: 'BACKLOG' }], unseen: 1 })
    expect(await getTaskBlockers({ taskId: task.id }, as(w.viewer))).toStrictEqual({ blockers: [], unseen: 2 })
    expect((await getTaskBlockers({ taskId: task.id }, as(w.owner))).blockers).toHaveLength(2)
    expect(JSON.stringify(planner)).not.toMatch(/Secret|HIDE/)
    // The task says it, in plain words; the other says nothing of it.
    const said = await getTaskActivity({ taskId: task.id }, as(w.viewer))
    expect(said.map(l => l.detail)).toEqual([{ fields: ['blockedBy'] }, { fields: ['blockedBy'] }])
    expect(await getTaskActivity({ taskId: seen.id }, as(w.owner))).toEqual([])
  })

  it('is refused to a Viewer; and one they can’t open as one that isn’t there @AS8', async () => {
    const w = await world()
    const [task, seen, secret] = [await w.task(w.grow, 'Launch'), await w.task(w.grow, 'Before'), await w.task(w.hide, 'Secret supplier')]
    expect((await refusal(addTaskBlocker({ taskId: task.id, blockedById: seen.id }, as(w.viewer))))![0]).toBe(403)
    // A role where the other task lives is no say over this one.
    expect((await refusal(addTaskBlocker({ taskId: (await w.task(w.shop, 'Theirs')).id, blockedById: task.id }, as(w.planner))))![0]).toBe(403)
    for (const change of [addTaskBlocker, removeTaskBlocker]) {
      const asked = (blockedById: string) => refusal(change({ taskId: task.id, blockedById }, as(w.planner)))
      expect(await asked(secret.id)).toEqual([404, BLOCKER_NOT_FOUND])
      expect(await asked('nothing-here')).toEqual(await asked(secret.id))
    }
    expect(await prisma.taskBlock.count()).toBe(0)
  })

  it('never waits on itself, however far round, with nothing named; nor when two are set at once', async () => {
    const w = await world()
    const [a, b, c] = [await w.task(w.grow, 'A'), await w.task(w.hide, 'Secret supplier'), await w.task(w.grow, 'C')]
    await prisma.taskBlock.createMany({ data: [{ taskId: b.id, blockedById: a.id }, { taskId: c.id, blockedById: b.id }] })
    expect(await refusal(addTaskBlocker({ taskId: a.id, blockedById: a.id }, as(w.planner)))).toEqual([409, WOULD_WAIT_ON_ITSELF])
    expect(await refusal(addTaskBlocker({ taskId: a.id, blockedById: c.id }, as(w.planner)))).toEqual([409, WOULD_WAIT_ON_ITSELF])
    for (let i = 0; i < 5; i++) {
      const [x, y] = [await w.task(w.grow, 'X'), await w.task(w.grow, 'Y')]
      const said = await Promise.all([refusal(addTaskBlocker({ taskId: x.id, blockedById: y.id }, as(w.planner))), refusal(addTaskBlocker({ taskId: y.id, blockedById: x.id }, as(w.planner)))])
      expect(said.filter(s => s !== null)).toEqual([[409, WOULD_WAIT_ON_ITSELF]])
    }
  })

  it('who plans it clears one, or those they can’t see, which stay the same tasks; deleting one clears it', async () => {
    const w = await world()
    const [task, seen, secret, other] = [await w.task(w.grow, 'Launch'), await w.task(w.shop, 'Instalments'), await w.task(w.hide, 'Secret supplier'), await w.task(w.grow, 'Other')]
    await prisma.taskBlock.createMany({ data: [seen, secret, other].map(t => ({ taskId: task.id, blockedById: t.id })) })
    expect(await removeTaskBlocker({ taskId: task.id, blockedById: seen.id }, as(w.planner))).toMatchObject({ blockers: [{ id: other.id }], unseen: 1 })
    expect(await removeTaskBlocker({ taskId: task.id, outOfSight: true }, as(w.planner))).toMatchObject({ blockers: [{ id: other.id }], unseen: 0 })
    await prisma.task.delete({ where: { id: other.id } })
    expect(await getTaskBlockers({ taskId: task.id }, as(w.planner))).toEqual({ blockers: [], unseen: 0 })
    expect(await prisma.task.count({ where: { id: { in: [seen.id, secret.id] } } })).toBe(2)
    expect((await refusal(removeTaskBlocker({ taskId: task.id }, as(w.planner))))![0]).toBe(400)
  })
})
