/** Finding a task to put in a plan: only what the person can open or plans in, and nothing that would make a circle (T4, T10). */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../test/db'
import { createProject, createTestTask, createUserWithRole, joinProjectAs } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { findTasks, type FindTasksArgs } from '../findTasks'

async function world() {
  const owner = await createUserWithRole('MEMBER')
  const person = await createUserWithRole('MEMBER')
  const [planned, seen, hidden] = [
    await createProject({ accessLevel: 'PRIVATE', key: 'GROW' }), await createProject({ accessLevel: 'PRIVATE', key: 'SHOP' }), await createProject({ accessLevel: 'PRIVATE', key: 'HIDE' }),
  ]
  await joinProjectAs(planned.id, person.id, 'PLANNER')
  await joinProjectAs(seen.id, person.id, 'VIEWER')
  let number = 0
  const task = (project: { id: string }, title: string, data: Record<string, unknown> = {}) =>
    createTestTask({ data: { projectId: project.id, number: ++number, title, onBehalfOfUserId: owner.id, ...data } })
  const find = async (args: FindTasksArgs) => (await findTasks(args, { user: person })).map(t => t.title).sort()
  return { person, planned, seen, hidden, task, find }
}

describe('finding a task to plan with @SC-2413', () => {
  it('a parent: whatever they can open, but itself and what is beneath it; nothing archived', async () => {
    const w = await world()
    const top = await w.task(w.planned, 'Top')
    const middle = await w.task(w.hidden, 'Middle', { parentId: top.id })
    await w.task(w.planned, 'Low', { parentId: middle.id })
    await w.task(w.seen, 'Seen')
    await w.task(w.hidden, 'Hidden')
    await w.task(w.planned, 'Archived', { archived: true })
    expect(await w.find({ as: 'parent', taskId: top.id })).toEqual(['Seen'])
    // For a task not made yet, nothing is left out but what is archived.
    expect(await w.find({ as: 'parent' })).toEqual(['Low', 'Seen', 'Top'])
  })

  it('subtasks: only where they plan, not what it is under nor what is here already, each with where it would move from', async () => {
    const w = await world()
    const top = await w.task(w.planned, 'Top')
    const here = await w.task(w.planned, 'Here', { parentId: top.id })
    await w.task(w.planned, 'Already', { parentId: here.id })
    const away = await w.task(w.hidden, 'Away')
    await w.task(w.planned, 'Elsewhere', { parentId: away.id })
    await w.task(w.planned, 'Free')
    await w.task(w.seen, 'Seen')
    const found = await findTasks({ as: 'subtask', taskId: here.id }, { user: w.person })
    expect(found.map(t => t.title).sort()).toEqual(['Elsewhere', 'Free'])
    expect(found.find(t => t.title === 'Elsewhere')!.parent).toStrictEqual({ name: 'Away', date: null })
  })

  it('what it waits on: whatever they can open but itself and what it waits on already', async () => {
    const w = await world()
    const [task, before] = [await w.task(w.planned, 'Task'), await w.task(w.seen, 'Before')]
    await prisma.taskBlock.create({ data: { taskId: task.id, blockedById: before.id } })
    await w.task(w.seen, 'Seen')
    await w.task(w.hidden, 'Hidden')
    expect(await w.find({ as: 'blocker', taskId: task.id })).toEqual(['Seen'])
  })

  it('by part of its name or by its key, the one whose key is typed first; a key they can’t open finds nothing', async () => {
    const w = await world()
    const [a, b, c] = [await w.task(w.planned, 'Instalments page'), await w.task(w.seen, 'Show instalments'), await w.task(w.hidden, 'Instalments, secretly')]
    expect(await w.find({ as: 'parent', text: ' INSTALMENTS ' })).toEqual(['Instalments page', 'Show instalments'])
    expect((await findTasks({ as: 'parent', text: `shop-${b.number}` }, { user: w.person })).map(t => t.key)).toEqual([`SHOP-${b.number}`])
    expect(await w.find({ as: 'parent', text: 'GROW-' })).toEqual(['Instalments page'])
    expect(await w.find({ as: 'parent', text: String(a.number) })).toEqual(['Instalments page'])
    expect(await w.find({ as: 'parent', text: `HIDE-${c.number}` })).toEqual([])
  })

  it('refuses a task they can’t open as one that isn’t there', async () => {
    const w = await world()
    const hidden = await w.task(w.hidden, 'Hidden')
    const said = (taskId: string) => findTasks({ as: 'parent', taskId }, { user: w.person }).then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    expect(await said(hidden.id)).toEqual(await said('nothing-here'))
    expect((await said(hidden.id))![0]).toBe(404)
  })
})
