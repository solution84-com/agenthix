/**
 * What the deprecated board reads answer, against the real test DB. A task is on no board
 * (adr-0176): the mobile app's board reads answer from saved views, the project's Task state board named by the
 * project's own id, with their deprecated fields empty.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import type { TaskState } from '@prisma/client'
import { getProjectBoards } from '../boardOperations'
import { getAllBoards, getBoard, getBoards } from '../queries'
import { createTask } from '../taskService'
import { createTaskType } from '../taskTypeService'
import { saveBoard } from '../boardSaveService'
import { originByPerson } from '../taskOnBehalfOf'
import { ctx } from './projectsHarness'

async function world() {
  const person = await createUserWithRole('MEMBER')
  const project = await createProject({ accessLevel: 'OPEN' })
  await prisma.projectMember.create({ data: { projectId: project.id, userId: person.id } })
  const bug = await createTaskType({ projectId: project.id, name: 'Bug' })
  const task = async (state: TaskState, data: Record<string, unknown> = {}, typeId?: string) => {
    const made = await createTask({ title: 'T', projectId: project.id, state, typeId, origin: originByPerson(person.id) })
    return Object.keys(data).length ? prisma.task.update({ where: { id: made.id }, data }) : made
  }
  return { person, project, bug, task }
}

describe('the deprecated board reads answer from saved views @SC-1794', () => {
  it("lists the Task state board by the project's id, then the saved boards, each with its view and counts and no deprecated columns", async () => {
    const { person, project, bug, task } = await world()
    await task('TODO')
    await task('BACKLOG')
    await task('TODO', { executionState: 'NEEDS_YOU' }, bug.id)
    const bugs = await saveBoard({ projectId: project.id, name: 'Bugs', kind: 'TYPE', typeId: bug.id }, async () => true)

    const boards = await getProjectBoards({ projectId: project.id }, ctx(person))
    expect(boards.map(b => b.id)).toEqual([project.id, bugs.id])
    expect(boards[0]).toMatchObject({ kind: 'PROJECT_TASKS', name: 'Task state', needsYouCount: 1, view: { kind: 'STATE' } })
    expect(boards[0].viewColumns.map(c => [c.key, c.count])).toEqual([['BACKLOG', 1], ['TODO', 2], ['IN_PROGRESS', 0], ['DONE', 0]])
    expect(boards[1]).toMatchObject({ kind: 'WORKFLOW', archivedAt: null, view: { kind: 'TYPE', typeId: bug.id } })
    expect((await getBoards({ projectId: project.id }, ctx(person) as never)).map(b => [b.id, b.view.kind])).toEqual([[project.id, 'STATE'], [bugs.id, 'TYPE']])
    expect((await getAllBoards(undefined, ctx(person) as never)).filter(b => b.project.id === project.id).map(b => b.id)).toEqual([project.id, bugs.id])
  })

  it("opens the Task state board by the project's id, its tasks in the project's order", async () => {
    const { person, project, task } = await world()
    const first = await task('BACKLOG')
    const second = await task('TODO')
    const board = await getBoard({ boardId: project.id }, ctx(person) as never)
    expect(board).toMatchObject({ id: project.id, view: { kind: 'STATE' } })
    expect(board.tasks.map(t => t.id)).toEqual([first.id, second.id])
    expect(board.tasks[0]).toMatchObject({ state: 'BACKLOG', taskKey: `${project.key}-${first.number}` })
  })
})
