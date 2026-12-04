import { describe, it, expect, vi, beforeEach } from 'vitest'

const prisma = vi.hoisted(() => ({ project: { findUnique: vi.fn(), findFirst: vi.fn() } }))
vi.mock('wasp/server', () => ({ prisma }))
vi.mock('../../../projects/membership', () => ({ visibleProjectsFilter: (userId: string) => ({ visibleTo: userId }) }))
vi.mock('../taskKey', () => ({ keyReaderOf: vi.fn() }))

import { withProjectId } from '../projectKey'

type Where = { AND: [{ key: string }, { visibleTo: string }] }

beforeEach(() => {
  prisma.project.findUnique.mockReset().mockResolvedValue(null)
  prisma.project.findFirst.mockReset().mockResolvedValue(null)
})

describe('withProjectId', () => {
  it('replaces a key, in any case, with the id of a project the person can see, and keeps the other arguments', async () => {
    prisma.project.findFirst.mockImplementation(async ({ where }: { where: Where }) => (where.AND[0].key === 'WAL' && where.AND[1].visibleTo === 'u1' ? { id: 'p1' } : null))
    expect(await withProjectId({ projectId: 'wal', title: 'x' }, 'u1')).toEqual({ projectId: 'p1', title: 'x' })
  })

  it('leaves a key as it came for someone who cannot see the project, and for a call on behalf of no one', async () => {
    prisma.project.findFirst.mockImplementation(async ({ where }: { where: Where }) => (where.AND[1].visibleTo === 'u1' ? { id: 'p1' } : null))
    const args = { projectId: 'WAL' }
    expect(await withProjectId(args, 'u2')).toBe(args)
    expect(await withProjectId(args, null)).toBe(args)
    expect(prisma.project.findFirst).toHaveBeenCalledTimes(1)
  })

  it('keeps an id as it is', async () => {
    prisma.project.findUnique.mockImplementation(async ({ where }: { where: { id?: string } }) => (where.id === 'abc123' ? { id: 'abc123' } : null))
    const args = { projectId: 'abc123' }
    expect(await withProjectId(args, 'u1')).toBe(args)
    expect(prisma.project.findUnique).toHaveBeenCalledTimes(1)
    expect(prisma.project.findFirst).not.toHaveBeenCalled()
  })

  it('leaves a uuid-shaped or unknown value for the operation to refuse, without a lookup for the former', async () => {
    const uuid = { projectId: '0b9f2c1e-0000-4000-8000-000000000000' }
    expect(await withProjectId(uuid, 'u1')).toBe(uuid)
    expect(prisma.project.findUnique).not.toHaveBeenCalled()
    const unknown = { projectId: 'NOPE' }
    expect(await withProjectId(unknown, 'u1')).toBe(unknown)
  })

  it('passes arguments with no projectId as they came', async () => {
    const args = { taskId: 't' }
    expect(await withProjectId(args, 'u1')).toBe(args)
    expect(await withProjectId(undefined, 'u1')).toBeUndefined()
    expect(await withProjectId({ projectId: 3 }, 'u1')).toEqual({ projectId: 3 })
  })
})
