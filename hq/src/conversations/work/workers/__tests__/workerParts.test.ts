/**
 * A brief runs only on a worker of its own part (the unit's collaboration spec, section 6, Workers): a brief taken on a
 * session that serves another part moves to its own part's worker before it runs, with only its part's briefs, and a
 * new brief that still reaches the dispatch on another part's session is failed, never run.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Session = { id: string; agentId: string; title: string; conversationId: string; primaryOwnerType: string; primaryOwnerId: string; userId: string; primaryWorkspaceId: string | null; workerChannelId: string | null; workerGeneration: number; status: string; closedReason: null; runtime: string; model: string | null; metadata: object }

const db = vi.hoisted(() => ({
  sessions: new Map<string, unknown>(),
  ops: new Map<string, { id: string; channelId: string | null; workerSessionId: string; boundaryType: string; boundaryId: string; brief: string; args: null; authorisedById: string }>(),
  moved: [] as unknown[],
}))
vi.mock('wasp/server', () => ({
  HttpError: class HttpError extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    agentSession: {
      findUnique: async ({ where }: { where: { id: string } }) => db.sessions.get(where.id) ?? null,
      update: async () => ({}),
    },
    operation: {
      findUnique: async ({ where }: { where: { id: string } }) => db.ops.get(where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => db.ops.get(where.id)!,
      updateMany: async () => ({ count: 1 }),
    },
    agent: { findUniqueOrThrow: async () => ({ id: 'a1' }), findUnique: async () => ({ id: 'a1' }) },
    project: { findUnique: async () => ({ name: 'Storefront' }) },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
      $executeRaw: async () => {},
      operation: { updateMany: async (args: unknown) => { db.moved.push(args); return { count: 1 } } },
    }),
  },
}))
const own = vi.hoisted(() => vi.fn())
vi.mock('../standingWorker', async () => {
  const actual = await vi.importActual<typeof import('../standingWorker')>('../standingWorker')
  return {
    slotOf: actual.slotOf,
    workerClosedReason: actual.workerClosedReason,
    standingWorker: own,
    findWorker: vi.fn(async () => null),
    freshWorker: vi.fn(),
    gainedReaderSince: vi.fn(async () => false),
  }
})
const dispatched = vi.hoisted(() => vi.fn(async () => ({ runId: 'r1' })))
vi.mock('../../../../agents/dispatchService', () => ({ resolveSiteIdForSession: async () => 'site', dispatchChatRun: dispatched }))
vi.mock('../../../../sessions/siteRuntimeStore', () => ({ getSession: async () => null, getRun: async () => null, cancelRun: async () => {} }))
// The sender's standing is checked against the real database in workerQueueStanding.integration.test.ts.
vi.mock('../../../../projects/taskOnBehalfOf', () => ({ personMayWorkInProject: async () => true }))
const settled = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../../coordinator/mailbox', () => ({ settleOperation: settled }))
vi.mock('../frames', () => ({ applyWorkerFrame: vi.fn() }))
vi.mock('../workModel', () => ({
  briefChoice: async () => ({ model: null, runtime: 'claude-sdk', resolution: null }),
  fellBackLine: async () => null,
  keepModelNote: async () => {},
}))
vi.mock('../../../sealing', () => ({ openText: (s: string) => s, openJson: () => ({}) }))

import { placeTakenBrief } from '../freshStart'
import { dispatchAccepted } from '../queue'

const PRIVATE = 'ch-private-u1'

function session(id: string, workerChannelId: string | null): Session {
  const row: Session = {
    id, agentId: 'a1', title: 'Work', conversationId: 'c1', primaryOwnerType: 'project', primaryOwnerId: 'p1', userId: 'u1',
    primaryWorkspaceId: null, workerChannelId, workerGeneration: 0, status: 'ACTIVE', closedReason: null, runtime: 'claude-sdk', model: null, metadata: {},
  }
  db.sessions.set(id, row)
  return row
}
function brief(id: string, workerSessionId: string, channelId: string | null) {
  db.ops.set(id, { id, channelId, workerSessionId, boundaryType: 'project', boundaryId: 'p1', brief: 'Look', args: null, authorisedById: 'u1' })
}

beforeEach(() => {
  db.sessions.clear(); db.ops.clear(); db.moved = []
  own.mockReset(); dispatched.mockClear(); settled.mockClear()
})

describe('a brief taken on a worker of another part @SC-960', () => {
  it("a Private channel's brief taken on the main conversation's worker moves to the Private channel's own worker", async () => {
    session('main', null)
    own.mockResolvedValue(session('mine', PRIVATE))
    brief('o1', 'main', PRIVATE)
    expect(await placeTakenBrief('main', 'o1')).toBe('mine')
    expect(own).toHaveBeenCalledWith(expect.objectContaining({ channelId: PRIVATE, conversationId: 'c1', personId: 'u1' }), { id: 'a1' }, 'Work')
    // Only that part's briefs move with it.
    expect(db.moved).toEqual([expect.objectContaining({ where: expect.objectContaining({ workerSessionId: 'main', channelId: PRIVATE }), data: { workerSessionId: 'mine', state: 'QUEUED' } })])
  })

  it('a session that served a part is never given a brief for a part with more readers: a main brief on a Private worker moves', async () => {
    session('mine', PRIVATE)
    own.mockResolvedValue(session('main', null))
    brief('o1', 'mine', null)
    expect(await placeTakenBrief('mine', 'o1')).toBe('main')
    expect(own).toHaveBeenCalledWith(expect.objectContaining({ channelId: null }), { id: 'a1' }, 'Work')
    expect(db.moved).toEqual([expect.objectContaining({ where: expect.objectContaining({ workerSessionId: 'mine', channelId: null }) })])
  })

  it("a brief of the worker's own part stays", async () => {
    session('mine', PRIVATE)
    brief('o1', 'mine', PRIVATE)
    expect(await placeTakenBrief('mine', 'o1')).toBeNull()
    expect(own).not.toHaveBeenCalled()
    expect(db.moved).toEqual([])
  })
})

describe('the dispatch of a brief on a worker of another part @SC-960', () => {
  it('is failed, never run', async () => {
    session('main', null)
    brief('o1', 'main', PRIVATE)
    expect(await dispatchAccepted('o1')).toBe(false)
    expect(dispatched).not.toHaveBeenCalled()
    expect(settled).toHaveBeenCalledWith('o1', expect.objectContaining({ state: 'FAILED' }))
  })

  it("runs a brief of the worker's own part", async () => {
    session('mine', PRIVATE)
    brief('o1', 'mine', PRIVATE)
    expect(await dispatchAccepted('o1')).toBe(true)
    expect(dispatched).toHaveBeenCalledTimes(1)
  })
})
