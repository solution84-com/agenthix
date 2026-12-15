import { describe, it, expect, vi, beforeEach } from 'vitest'

const prisma = vi.hoisted(() => ({
  task: { findFirst: vi.fn() },
}))
vi.mock('wasp/server', () => ({ prisma }))
vi.mock('../runPerson', () => ({ actingPerson: vi.fn() }))

import { taskIdFor, withTaskId } from '../taskKey'
import { taskProjectsFilter } from '../../../projects/taskAccess'

beforeEach(() => {
  prisma.task.findFirst.mockReset().mockResolvedValue(null)
})

describe('taskIdFor', () => {
  it('finds a task by its id, only in a project whose tasks the person sees', async () => {
    prisma.task.findFirst.mockResolvedValue({ id: 't1' })
    expect(await taskIdFor(' t1 ', 'u1')).toEqual({ taskId: 't1' })
    expect(prisma.task.findFirst).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { id: 't1', project: taskProjectsFilter('u1') } }))
  })

  it('finds a task by its key in any case, only in a project whose tasks the person sees', async () => {
    prisma.task.findFirst.mockResolvedValueOnce(null).mockResolvedValue({ id: 't2' })
    expect(await taskIdFor('wal-2', 'u1')).toEqual({ taskId: 't2' })
    expect(prisma.task.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { number: 2, project: { AND: [{ key: 'WAL' }, taskProjectsFilter('u1')] } },
    }))
  })

  it('reads no key for no one', async () => {
    expect(await taskIdFor('WAL-2', null)).toEqual({ refusal: expect.stringMatching(/no task with the key or id "WAL-2"/) })
    expect(prisma.task.findFirst).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { id: 'WAL-2' } }))
  })

  it('refuses words that name no task, saying so', async () => {
    expect(await taskIdFor('WAL-2', 'u1')).toEqual({ refusal: expect.stringMatching(/no task with the key or id "WAL-2"/) })
    expect(await taskIdFor('nonsense', 'u1')).toEqual({ refusal: expect.stringMatching(/no task/) })
  })
})

describe('withTaskId', () => {
  it('replaces a key with the id and keeps the other arguments', async () => {
    prisma.task.findFirst.mockResolvedValue({ id: 't2' })
    expect(await withTaskId({ taskId: 'WAL-2', title: 'x' }, 'u1')).toEqual({ taskId: 't2', title: 'x' })
  })

  it('passes arguments with no taskId as they came', async () => {
    const args = { projectId: 'p' }
    expect(await withTaskId(args, 'u1')).toBe(args)
    expect(await withTaskId(undefined, 'u1')).toBeUndefined()
  })

  it('throws not_found for a key that names no task', async () => {
    await expect(withTaskId({ taskId: 'WAL-9' }, 'u1')).rejects.toMatchObject({ code: 'not_found' })
  })
})
