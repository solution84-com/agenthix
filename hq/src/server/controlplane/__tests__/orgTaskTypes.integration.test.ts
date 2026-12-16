/**
 * The organisation's task types: defined once by an organisation admin through a connection, with their statuses, and
 * offered in every project beside its own. Tasks name one by typeId on create_task, update_task and list_tasks; boards
 * and a task's details read its statuses. A name is unique across the organisation's and every project's types. A
 * screen's operations never change one, and it is archived, never deleted.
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
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn(), emitBoardChanged: vi.fn() }))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import { callOperation } from '../operations'
import * as ops from '../orgTaskTypeOps'
import { createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'
import { connectionCaller } from '../../../shared/testing/connectionCaller'
import { createTaskType, deleteTaskType, updateTaskType as updateTaskTypeRecord } from '../../../projects/taskTypeService'
import {
  addTypeColumn, archiveTaskType, getTaskTypes, moveTypeColumnToState, removeTypeColumn, setDefaultTypeColumn, updateTaskType, updateTypeColumn,
} from '../../../projects/taskTypeOperations'
import { readBoard } from '../../../projects/boardViewService'
import { chatCtx, chatSession } from './controlPlaneFixtures'

let admin: { id: string }
let member: { id: string }
let a: { id: string; key: string }
let b: { id: string; key: string }

const adminConnection = () => connectionCaller({ userId: admin.id, role: 'ADMIN' })
const call = (name: string, args: Record<string, unknown>, ctx = adminConnection()) => callOperation(name, ctx, args) as Promise<any>

const BUG_STATUSES = [
  { name: 'Reported', state: 'BACKLOG' }, { name: 'Confirmed', state: 'TODO' }, { name: 'Triaged', state: 'TODO', default: true },
  { name: 'Fixing', state: 'IN_PROGRESS' }, { name: 'Fixed', state: 'DONE' }, { name: "Won't fix", state: 'DONE' },
]

beforeEach(async () => {
  admin = await createUserWithRole('ADMIN')
  member = await createUserWithRole('MEMBER')
  a = await createProject({ name: 'Web' })
  b = await createProject({ name: 'Mobile' })
  for (const p of [a, b]) {
    await joinProjectAs(p.id, admin.id, 'ADMIN')
    await joinProjectAs(p.id, member.id, 'MEMBER')
  }
})

async function makeBug() {
  return call('create_org_task_type', { name: 'Bug', icon: 'bug', statuses: BUG_STATUSES })
}

describe('an organisation admin defines a type once, with its statuses @SC-2504', () => {
  it('makes it with its statuses in order, each state\'s default the one marked or its first, and lists it', async () => {
    const bug = await makeBug()
    expect(bug).toMatchObject({ name: 'Bug', icon: 'bug', kind: 'CUSTOM', organisation: true, archived: false })
    expect(bug.columns.map((c: any) => [c.name, c.state, c.defaultForState ?? false])).toEqual([
      ['Reported', 'BACKLOG', true], ['Confirmed', 'TODO', false], ['Triaged', 'TODO', true],
      ['Fixing', 'IN_PROGRESS', true], ['Fixed', 'DONE', true], ["Won't fix", 'DONE', false],
    ])
    expect((await call('list_org_task_types', {})).types.map((t: any) => t.name)).toEqual(['Bug'])
    expect((await prisma.taskType.findUniqueOrThrow({ where: { id: bug.typeId } })).projectId).toBeNull()
  })

  it('gives it one status a state when none are named, and refuses statuses that leave a state without one', async () => {
    const plain = await call('create_org_task_type', { name: 'Chore' })
    expect(plain.columns.map((c: any) => c.state)).toEqual(['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE'])
    await expect(call('create_org_task_type', { name: 'Half', statuses: [{ name: 'Open', state: 'TODO' }] })).rejects.toMatchObject({ code: 'invalid' })
  })

  it('is offered by list_boards in every project, beside the project\'s own types', async () => {
    const bug = await makeBug()
    for (const p of [a, b]) {
      const { types } = await call('list_boards', { projectId: p.id })
      expect(types.map((t: any) => t.name)).toEqual(['Task', 'Epic', 'Initiative', 'Bug'])
      expect(types.find((t: any) => t.typeId === bug.typeId)).toMatchObject({ organisation: true, kind: 'CUSTOM' })
      expect(types.filter((t: any) => t.organisation)).toHaveLength(1)
    }
  })

  it('applies a rename everywhere, with no copies', async () => {
    const bug = await makeBug()
    await call('update_org_task_type', { typeId: bug.typeId, name: 'Defect' })
    for (const p of [a, b]) expect((await call('list_boards', { projectId: p.id })).types.at(-1).name).toBe('Defect')
    expect(await prisma.taskType.count({ where: { projectId: null } })).toBe(1)
  })
})

describe('tasks name it by typeId, in any project @SC-2504', () => {
  it('create_task lands in its default status for the state; update_task moves it among its statuses; list_tasks filters by it', async () => {
    const bug = await makeBug()
    const column = (name: string) => bug.columns.find((c: any) => c.name === name).columnId
    const inA = await call('create_task', { projectId: a.id, title: 'Crash on save', typeId: bug.typeId })
    const inB = await call('create_task', { projectId: b.id, title: 'Crash on load', typeId: bug.typeId, state: 'TODO' })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: inA.taskId } })).toMatchObject({ typeId: bug.typeId, columnId: column('Reported'), state: 'BACKLOG' })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: inB.taskId } })).toMatchObject({ typeId: bug.typeId, columnId: column('Triaged'), state: 'TODO' })
    expect(inA.task).toMatchObject({ type: 'Bug', column: 'Reported' })

    await call('update_task', { taskId: inA.taskId, state: 'IN_PROGRESS' })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: inA.taskId } })).toMatchObject({ columnId: column('Fixing'), state: 'IN_PROGRESS' })
    await call('update_task', { taskId: inA.taskId, columnId: column("Won't fix") })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: inA.taskId } })).toMatchObject({ columnId: column("Won't fix"), state: 'DONE' })

    const details = await call('get_task_details', { taskId: inB.taskId })
    expect(details.typeColumns.map((c: any) => c.name)).toEqual(BUG_STATUSES.map(s => s.name))
    expect((await call('list_tasks', { projectId: a.id, typeId: bug.typeId })).tasks.map((t: any) => t.taskId)).toEqual([inA.taskId])
  })

  it('a task of a project\'s own type changes to it, and a status of another type is refused', async () => {
    const bug = await makeBug()
    const made = await call('create_task', { projectId: a.id, title: 'Plain' })
    await call('update_task', { taskId: made.taskId, typeId: bug.typeId })
    expect(await prisma.task.findUniqueOrThrow({ where: { id: made.taskId } })).toMatchObject({ typeId: bug.typeId, state: 'BACKLOG' })
    const other = await call('create_task', { projectId: b.id, title: 'Other' })
    const ownColumn = (await prisma.task.findUniqueOrThrow({ where: { id: other.taskId } })).columnId
    await expect(call('update_task', { taskId: made.taskId, columnId: ownColumn })).rejects.toMatchObject({ code: 'invalid' })
  })

  it('a board of the type in one project shows that project\'s tasks alone', async () => {
    const bug = await makeBug()
    await call('create_task', { projectId: a.id, title: 'In Web', typeId: bug.typeId })
    await call('create_task', { projectId: b.id, title: 'In Mobile', typeId: bug.typeId })
    const read = await readBoard({ projectId: a.id, kind: 'TYPE', typeId: bug.typeId }, { userId: admin.id, seesWork: true })
    const titles = read.columns.flatMap(c => c.cards.map(card => card.title))
    expect(titles).toEqual(['In Web'])
    expect(read.columns.map(c => c.name)).toEqual(BUG_STATUSES.map(s => s.name))
  })
})

describe('the screens read it where a task is made or shown, not in a project\'s settings @SC-2504', () => {
  it('lists it after the project\'s own types when the offered types are asked for, and not otherwise', async () => {
    await makeBug()
    const context = { user: { id: member.id } } as any
    expect((await getTaskTypes({ projectId: a.id, offered: true }, context)).map(t => [t.name, t.projectId])).toEqual([
      ['Task', a.id], ['Epic', a.id], ['Initiative', a.id], ['Bug', null],
    ])
    expect((await getTaskTypes({ projectId: a.id }, context)).map(t => t.name)).toEqual(['Task', 'Epic', 'Initiative'])
  })
})

describe('a name is the organisation\'s or a project\'s, never both @SC-2504', () => {
  it('refuses an organisation type a name a project\'s type has, ignoring case, naming no project', async () => {
    await createTaskType({ projectId: b.id, name: 'Feature request' })
    const err = await call('create_org_task_type', { name: 'feature REQUEST' }).catch(e => e)
    expect(err).toMatchObject({ code: 'conflict' })
    expect(err.message).toMatch(/A project already has a task type/)
    expect(err.message).not.toMatch(/Mobile|Web/)
    await expect(call('create_org_task_type', { name: 'Task' })).rejects.toMatchObject({ code: 'conflict' })
  })

  it('refuses a project\'s type, made or renamed, a name the organisation\'s has', async () => {
    await makeBug()
    await expect(createTaskType({ projectId: a.id, name: 'bug' })).rejects.toMatchObject({ statusCode: 409 })
    const own = await createTaskType({ projectId: a.id, name: 'Spike' })
    await expect(updateTaskType({ typeId: own.id, name: 'BUG' }, { user: { id: admin.id } } as any)).rejects.toMatchObject({ statusCode: 409 })
  })

  it('refuses two organisation types of one name, and a rename onto another\'s', async () => {
    const bug = await makeBug()
    await call('create_org_task_type', { name: 'Chore' })
    await expect(call('create_org_task_type', { name: 'Bug' })).rejects.toMatchObject({ code: 'conflict' })
    await expect(call('update_org_task_type', { typeId: bug.typeId, name: 'chore' })).rejects.toMatchObject({ code: 'conflict' })
  })
})

describe('who may change it @SC-2504', () => {
  it('a member\'s connection lists the types and is refused every change', async () => {
    const bug = await makeBug()
    const theirs = connectionCaller({ userId: member.id, role: 'MEMBER' })
    expect((await call('list_org_task_types', {}, theirs)).types).toHaveLength(1)
    for (const [tool, args] of [['create_org_task_type', { name: 'Mine' }], ['update_org_task_type', { typeId: bug.typeId, name: 'X' }], ['archive_org_task_type', { typeId: bug.typeId }]] as const) {
      await expect(call(tool, args, theirs)).rejects.toMatchObject({ code: 'forbidden' })
    }
    expect(await prisma.taskType.count({ where: { projectId: null } })).toBe(1)
  })

  it('refuses an admin\'s connection limited to some projects, one without Manage, and any run or turn', async () => {
    // The admin's own chat: the run acts for an organisation admin, and is still refused, being no connection.
    await chatSession(admin.id)
    await expect(call('create_org_task_type', { name: 'X' }, connectionCaller({ userId: admin.id, role: 'ADMIN', projectIds: [a.id] }))).rejects.toMatchObject({ code: 'forbidden' })
    await expect(call('create_org_task_type', { name: 'X' }, connectionCaller({ userId: admin.id, role: 'ADMIN', groups: new Set(['read']) }))).rejects.toMatchObject({ code: 'forbidden' })
    await expect(ops.createOrgTaskTypeOp(chatCtx(admin.id, 'ADMIN'), { name: 'X' })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(ops.listOrgTaskTypesOp(chatCtx(admin.id, 'ADMIN'), {})).rejects.toMatchObject({ code: 'forbidden' })
    expect(await prisma.taskType.count({ where: { projectId: null } })).toBe(0)
  })

  it('no project\'s screens change it or its statuses', async () => {
    const bug = await makeBug()
    const context = { user: { id: admin.id } } as any
    await expect(updateTaskType({ typeId: bug.typeId, name: 'Mine now' }, context)).rejects.toMatchObject({ statusCode: 403 })
    await expect(archiveTaskType({ typeId: bug.typeId }, context)).rejects.toMatchObject({ statusCode: 403 })
    await expect(addTypeColumn({ typeId: bug.typeId, name: 'Extra', state: 'TODO' }, context)).rejects.toMatchObject({ statusCode: 403 })
    const status = bug.columns[0].columnId
    await expect(updateTypeColumn({ columnId: status, name: 'Mine now' }, context)).rejects.toMatchObject({ statusCode: 403 })
    await expect(setDefaultTypeColumn({ columnId: status }, context)).rejects.toMatchObject({ statusCode: 403 })
    await expect(moveTypeColumnToState({ columnId: status, state: 'DONE' }, context)).rejects.toMatchObject({ statusCode: 403 })
    await expect(removeTypeColumn({ columnId: status }, context)).rejects.toMatchObject({ statusCode: 403 })
    // Nor does the service beneath the screens, whoever calls it.
    await expect(updateTaskTypeRecord({ typeId: bug.typeId, name: 'Mine now' })).rejects.toMatchObject({ statusCode: 404 })
    expect((await call('list_org_task_types', {})).types[0]).toMatchObject({ name: 'Bug', columns: expect.any(Array) })
    expect((await call('list_org_task_types', {})).types[0].columns).toHaveLength(BUG_STATUSES.length)
  })
})

describe('it is archived, never deleted @SC-2504', () => {
  it('refuses archiving while a task of it is open in any project, then archives it: no new task is made of it', async () => {
    const bug = await makeBug()
    const open = await call('create_task', { projectId: b.id, title: 'Open bug', typeId: bug.typeId })
    await expect(call('archive_org_task_type', { typeId: bug.typeId })).rejects.toMatchObject({ code: 'conflict' })
    await call('update_task', { taskId: open.taskId, state: 'DONE' })
    expect(await call('archive_org_task_type', { typeId: bug.typeId })).toMatchObject({ archived: true })
    await expect(call('create_task', { projectId: a.id, title: 'New', typeId: bug.typeId })).rejects.toMatchObject({ code: 'invalid' })
    expect((await call('list_org_task_types', {})).types).toEqual([])
    expect((await call('list_org_task_types', { includeArchived: true })).types).toHaveLength(1)
    expect((await call('list_boards', { projectId: a.id })).types.some((t: any) => t.organisation)).toBe(false)
    expect(await call('archive_org_task_type', { typeId: bug.typeId, archived: false })).toMatchObject({ archived: false })
  })

  it('is never deleted, and a project\'s type is not changed through these tools', async () => {
    const bug = await makeBug()
    await expect(deleteTaskType(bug.typeId)).rejects.toMatchObject({ statusCode: 400 })
    const own = await createTaskType({ projectId: a.id, name: 'Spike' })
    await expect(call('update_org_task_type', { typeId: own.id, name: 'Renamed' })).rejects.toMatchObject({ code: 'not_found' })
    await expect(call('archive_org_task_type', { typeId: own.id })).rejects.toMatchObject({ code: 'not_found' })
  })
})
