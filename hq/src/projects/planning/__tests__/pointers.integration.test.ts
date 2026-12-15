/** What a task says of a parent or a milestone in another project: its name and date to anyone, where it is only to who can open it (A14). */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createProject, createTeamSpace, createTestTask, createUserWithRole, joinProjectAs, joinSpaceAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { milestonePointers, taskPointers } from '../pointers'

const FINISH = new Date('2027-03-19')

async function plan(data: Record<string, unknown> = {}) {
  const project = await createProject({ accessLevel: 'PRIVATE', key: 'GROW', ...data })
  const owner = await createUserWithRole('MEMBER')
  const task = await createTestTask({ data: { projectId: project.id, number: 12, title: 'Pay in three', planFinish: FINISH, onBehalfOfUserId: owner.id } })
  const milestone = await prisma.milestone.create({ data: { projectId: project.id, number: 14, name: 'Spring sale 2027', date: FINISH } })
  return { project, task, milestone }
}

describe('what a task points to, as each reader is shown it @AS7 @SC-2414', () => {
  it.each(['VIEWER', 'PLANNER', 'MEMBER', 'ADMIN'] as const)('its %s can open it: its id and key too', async (role) => {
    const { project, task, milestone } = await plan()
    const reader = await createUserWithRole('MEMBER')
    await joinProjectAs(project.id, reader.id, role)
    expect((await taskPointers([task.id], reader.id)).get(task.id)).toStrictEqual({ name: 'Pay in three', date: FINISH, id: task.id, key: 'GROW-12' })
    expect((await milestonePointers([milestone.id], reader.id)).get(milestone.id))
      .toStrictEqual({ name: 'Spring sale 2027', date: FINISH, released: false, id: milestone.id, key: 'GROW-14' })
  })

  it("someone outside, an organisation's admin too: its name and date, and no field that says where it is", async () => {
    const { task, milestone } = await plan()
    for (const role of ['MEMBER', 'ADMIN'] as const) {
      const reader = await createUserWithRole(role)
      expect((await taskPointers([task.id], reader.id)).get(task.id)).toStrictEqual({ name: 'Pay in three', date: FINISH })
      expect((await milestonePointers([milestone.id], reader.id)).get(milestone.id)).toStrictEqual({ name: 'Spring sale 2027', date: FINISH, released: false })
    }
  })

  it('of a released milestone: that it is released, and to nobody the day it was', async () => {
    const { project, milestone } = await plan()
    await prisma.milestone.update({ where: { id: milestone.id }, data: { releasedAt: new Date('2027-03-21') } })
    const [inside, outside] = [await createUserWithRole('MEMBER'), await createUserWithRole('MEMBER')]
    await joinProjectAs(project.id, inside.id, 'VIEWER')
    expect((await milestonePointers([milestone.id], inside.id)).get(milestone.id))
      .toStrictEqual({ name: 'Spring sale 2027', date: FINISH, released: true, id: milestone.id, key: 'GROW-14' })
    expect((await milestonePointers([milestone.id], outside.id)).get(milestone.id))
      .toStrictEqual({ name: 'Spring sale 2027', date: FINISH, released: true })
  })

  it('a project open to its space is opened by its people, and by nobody else', async () => {
    const space = await createTeamSpace()
    const { task } = await plan({ accessLevel: 'SPACE', spaceId: space.id })
    const [inside, outside] = [await createUserWithRole('MEMBER'), await createUserWithRole('MEMBER')]
    await joinSpaceAs(space.id, inside.id)
    expect((await taskPointers([task.id], inside.id)).get(task.id)?.key).toBe('GROW-12')
    expect((await taskPointers([task.id], outside.id)).get(task.id)).toStrictEqual({ name: 'Pay in three', date: FINISH })
  })

  it('answers each of several by its own project; nothing to point to, and one that is gone, have no entry', async () => {
    const [mine, theirs] = [await plan(), await plan({ key: 'SHOP' })]
    const reader = await createUserWithRole('MEMBER')
    await joinProjectAs(mine.project.id, reader.id, 'VIEWER')
    const shown = await taskPointers([mine.task.id, null, theirs.task.id, mine.task.id, 'gone'], reader.id)
    expect([...shown.keys()].sort()).toEqual([mine.task.id, theirs.task.id].sort())
    expect([shown.get(mine.task.id)?.key, shown.get(theirs.task.id)?.key]).toEqual(['GROW-12', undefined])
    expect((await taskPointers([null], reader.id)).size).toBe(0)
  })
})
