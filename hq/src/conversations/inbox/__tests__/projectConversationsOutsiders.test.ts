/**
 * The project-keyed reads of conversations stand on the project's own check (outsiders.test.ts is the same for
 * conversation-keyed ones): someone signed out is refused 401 and someone outside the project is told it does not
 * exist, before any conversation, record or agent is read. The listing rule itself, against the real database:
 * `projectConversations.integration.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { reads, prisma, HttpError } = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const reads: string[] = []
  const prisma = new Proxy({}, {
    get: (_t, model: string) => new Proxy({}, {
      get: (_m, method: string) => {
        reads.push(`${model}.${method}`)
        throw new Error(`read ${model}.${method} past the project's check`)
      },
    }),
  })
  return { reads, prisma, HttpError }
})
vi.mock('wasp/server', () => ({ prisma, HttpError }))
vi.mock('../../../projects/resourceEntitlement', () => ({
  requireProjectVisible: async () => { throw new HttpError(404, 'Project not found') },
}))
vi.mock('../../primaryAgent', () => ({
  agentChoicesFor: async () => { throw new HttpError(404, 'Project not found') },
}))

import { getProjectConversations } from '../projectConversations'
import { getStartDefaults } from '../../startDefaults'

type Op = (args: never, context: { user?: { id: string } | null }) => Promise<unknown>
const ops: [string, Op][] = [['getProjectConversations', getProjectConversations as Op], ['getStartDefaults', getStartDefaults as Op]]
const args = { projectId: 'payments' }

beforeEach(() => { reads.length = 0 })

describe('the project-keyed reads, for someone outside the project', () => {
  it.each(ops)('%s refuses someone signed out with 401, reading nothing', async (_name, op) => {
    await expect(op(args as never, {})).rejects.toMatchObject({ statusCode: 401 })
    expect(reads).toEqual([])
  })

  it.each(ops)('%s tells someone outside the project it does not exist, reading nothing else', async (_name, op) => {
    await expect(op(args as never, { user: { id: 'leo' } })).rejects.toMatchObject({ statusCode: 404 })
    expect(reads).toEqual([])
  })

  it('refuses a filter it does not know before reading anything', async () => {
    await expect(getProjectConversations({ projectId: 'payments', filter: 'everyone' } as never, { user: { id: 'leo' } })).rejects.toMatchObject({ statusCode: 400 })
    expect(reads).toEqual([])
  })
})
