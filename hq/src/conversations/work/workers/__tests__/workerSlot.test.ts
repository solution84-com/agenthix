/**
 * A worker's slot is its conversation, boundary, person, workspace and part (owner decision, area 7; the unit's
 * collaboration spec, section 6): a brief naming a workspace has a worker of its own there, work whose records go to a
 * channel has a worker of its own apart from the main conversation's, and two made at once for one slot make one, a
 * slot with no workspace too (made under the slot's lock, which the unique row cannot do for a null workspace).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = { id: string; conversationId: string; primaryOwnerType: string; primaryOwnerId: string; userId: string; primaryWorkspaceId: string | null; workerChannelId: string | null; workerGeneration: number; status: string; closedReason: null; metadata?: unknown }
type Op = { id: string; workerSessionId: string; runId: string | null; channelId: string | null }

const db = vi.hoisted(() => {
  const state = { rows: [] as Row[], ops: [] as Op[], locks: [] as string[], chain: Promise.resolve() as Promise<unknown> }
  const matches = (where: Partial<Row>) => (r: Row) => (Object.keys(where) as (keyof Row)[]).every(k => r[k] === where[k])
  const agentSession = {
    findFirst: async ({ where }: { where: Partial<Row> }) =>
      state.rows.filter(matches(where)).sort((a, b) => b.workerGeneration - a.workerGeneration)[0] ?? null,
    create: async ({ data }: { data: Omit<Row, 'id' | 'status' | 'closedReason'> }) => {
      const row = { ...data, id: `s${state.rows.length + 1}`, status: 'ACTIVE', closedReason: null } as Row
      state.rows.push(row)
      return row
    },
  }
  type OpWhere = { workerSessionId: string; runId: { not: null }; channelId?: { not: string | null }; OR?: [{ channelId: null }, { channelId: { not: string } }] }
  const operation = {
    findFirst: async ({ where }: { where: OpWhere }) => state.ops.find(o => o.workerSessionId === where.workerSessionId && o.runId !== null
      && (where.OR ? o.channelId === null || o.channelId !== where.OR[1].channelId.not : o.channelId !== where.channelId!.not)) ?? null,
  }
  return Object.assign(state, { agentSession, operation })
})
vi.mock('wasp/server', () => ({
  prisma: {
    agentSession: db.agentSession,
    operation: db.operation,
    conversationChannel: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, conversationId: 'c1', place: 'person:u1' }) },
    // One transaction at a time, as the slot's advisory lock makes them.
    $transaction: (fn: (tx: unknown) => Promise<unknown>) => {
      const run = db.chain.then(() => fn({
        agentSession: db.agentSession,
        $executeRaw: async (_s: TemplateStringsArray, key: string) => { db.locks.push(key) },
      }))
      db.chain = run.catch(() => {})
      return run
    },
  },
}))
// Nothing cut, as in a task's thread: no reader is recorded or compared.
vi.mock('../../../members/parts', () => ({ workerPartReaders: async () => null, partGainedReader: () => false }))
// Memory held by a session is the memory rule's to test (conversations/memory/__tests__/heldMemory.test.ts).
const memory = vi.hoisted(() => ({ mayUse: true }))
vi.mock('../../../memory/heldMemoryMark', () => ({ heldMemory: (m: unknown) => (m as { heldMemory?: boolean } | null)?.heldMemory === true }))
vi.mock('../../../memory/memoryRule', () => ({ sessionMayUseMemory: async () => memory.mayUse }))
vi.mock('../../../../agents/dispatchService', () => ({ resolveSiteIdForSession: vi.fn(async () => 'site') }))
vi.mock('../../../../agents/dispatchPayloads', () => ({ toSeed: (s: unknown) => s }))
vi.mock('../../../../agents/runModel', () => ({ chooseBoundaryRun: vi.fn(async () => ({ runtime: 'claude-sdk' })) }))
const seeded = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../../../sessions/siteRuntimeStore', () => ({ createSession: seeded }))

import { findWorker, gainedReaderSince, slotOf, standingWorker } from '../standingWorker'

const slot = (workspaceId: string | null, channelId: string | null = null) => ({ conversationId: 'c1', boundary: { type: 'project' as const, id: 'p1' }, personId: 'u1', workspaceId, channelId })
const agent = { id: 'a1' }
const PRIVATE = 'ch-private-u1'

beforeEach(() => { db.rows = []; db.ops = []; db.locks = []; memory.mayUse = true; seeded.mockClear() })

describe("a conversation's worker in a workspace", () => {
  it('is its own worker, apart from the place\'s files and from another workspace', async () => {
    const files = await standingWorker(slot(null), agent, 'Tidy the notes')
    const code = await standingWorker(slot('w1'), agent, 'Build the login page')
    const other = await standingWorker(slot('w2'), agent, 'Fix the footer')
    expect(new Set([files.id, code.id, other.id]).size).toBe(3)
    expect(code.primaryWorkspaceId).toBe('w1')
    expect(files.primaryWorkspaceId).toBeNull()
    expect((await standingWorker(slot('w1'), agent, 'Again'))!.id).toBe(code.id)
    expect(slotOf(code)).toEqual(slot('w1'))
    expect((await findWorker(slot('w2')))!.id).toBe(other.id)
  })

  it('two made at once for one slot make one, with or without a workspace', async () => {
    for (const ws of [null, 'w1']) {
      const [a, b] = await Promise.all([standingWorker(slot(ws), agent, 'One'), standingWorker(slot(ws), agent, 'Two')])
      expect(a.id).toBe(b.id)
    }
    expect(db.rows).toHaveLength(2)
    expect(seeded).toHaveBeenCalledTimes(2)
    expect(new Set(db.locks).size).toBe(2)
  })
})

describe("a conversation's worker in one part @SC-960", () => {
  it("work from a Private channel and from the main conversation in the same place run in different sessions", async () => {
    const main = await standingWorker(slot(null), agent, 'Check the checkout')
    const own = await standingWorker(slot(null, PRIVATE), agent, 'Check my notes')
    expect(own.id).not.toBe(main.id)
    expect(own.workerChannelId).toBe(PRIVATE)
    expect(main.workerChannelId).toBeNull()
    // Each part's follow-ups reuse its own worker.
    expect((await standingWorker(slot(null, PRIVATE), agent, 'Again')).id).toBe(own.id)
    expect((await standingWorker(slot(null), agent, 'Again')).id).toBe(main.id)
    expect(slotOf(own)).toEqual(slot(null, PRIVATE))
    expect(new Set(db.locks).size).toBe(2)
  })

  it("a session that ran a brief of another part takes no brief of its slot: it gets a fresh one", async () => {
    const legacy = await standingWorker(slot(null), agent, 'Work')
    // A session from before parts were kept apart, whose run took a Private channel's brief.
    db.ops.push({ id: 'o1', workerSessionId: legacy.id, runId: 'r1', channelId: PRIVATE })
    expect(await gainedReaderSince(legacy, slot(null))).toBe(true)
    const next = await standingWorker(slot(null), agent, 'Next')
    expect(next.id).not.toBe(legacy.id)
    expect(next.workerGeneration).toBe(1)
  })

  it("a channel's session that ran a main brief takes no brief of the channel, and one that ran only its own does", async () => {
    const own = await standingWorker(slot(null, PRIVATE), agent, 'Mine')
    db.ops.push({ id: 'o1', workerSessionId: own.id, runId: 'r1', channelId: PRIVATE })
    expect(await gainedReaderSince(own, slot(null, PRIVATE))).toBe(false)
    db.ops.push({ id: 'o2', workerSessionId: own.id, runId: 'r2', channelId: null })
    expect(await gainedReaderSince(own, slot(null, PRIVATE))).toBe(true)
  })

  it('a brief moved to a session and not yet run does not count as served', async () => {
    const main = await standingWorker(slot(null), agent, 'Work')
    db.ops.push({ id: 'o1', workerSessionId: main.id, runId: null, channelId: PRIVATE })
    expect(await gainedReaderSince(main, slot(null))).toBe(false)
  })
})

describe("a worker that holds its person's memory (rule 19) @SC-960", () => {
  it('gets a fresh session once the one memory rule refuses it, and keeps its own while the rule allows', async () => {
    const held = await standingWorker(slot(null), agent, 'Work')
    held.metadata = { heldMemory: true }
    expect(await gainedReaderSince(held, slot(null))).toBe(false)
    memory.mayUse = false
    expect(await gainedReaderSince(held, slot(null))).toBe(true)
  })

  it("keeps a Private channel's session that holds no memory, though the rule refuses workers memory there", async () => {
    memory.mayUse = false
    const own = await standingWorker(slot(null, PRIVATE), agent, 'Mine')
    db.ops.push({ id: 'o1', workerSessionId: own.id, runId: 'r1', channelId: PRIVATE })
    expect(await gainedReaderSince(own, slot(null, PRIVATE))).toBe(false)
    expect((await standingWorker(slot(null, PRIVATE), agent, 'Again')).id).toBe(own.id)
  })
})
