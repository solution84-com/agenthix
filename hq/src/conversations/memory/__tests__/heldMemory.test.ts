/**
 * When a conversation's people grow (collaboration section 9; safeguards, section 4; security rule 19): a worker given
 * its person's memory that the one memory rule now refuses takes no further brief on that session, and a run of it
 * still going stops, recorded under the person it was for.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { resetWorld, world } from './memoryWorld'

vi.mock('wasp/server', async () => (await import('./memoryWorld')).waspServer)
vi.mock('../../members/reading', async () => (await import('./memoryWorld')).reading)
vi.mock('../../../projects/personalProject', async () => (await import('./memoryWorld')).personalProject)
vi.mock('../../../comments/readers', async () => (await import('./memoryWorld')).readers)
vi.mock('../../work/toolCalls/stop', () => ({ stopOperation: async () => ({ stopped: true }) }))
vi.mock('../../coordinator/liveTurns', () => ({ stopLive: () => false }))

import { heldMemory, memoryWithdrawn } from '../heldMemoryMark'
import { afterPeopleJoined, type HeldMemoryDeps } from '../heldMemory'

const worker = (place: { type: string; id: string }, metadata: { heldMemory?: boolean } = { heldMemory: true }) => ({
  id: `w-${place.id}`, metadata, userId: 'sam', conversationId: 'c1', primaryOwnerType: place.type, primaryOwnerId: place.id,
})
const STOREFRONT = { type: 'project', id: 'storefront' }
const PAYMENTS = { type: 'project', id: 'payments' }
const SAMS_SPACE = { type: 'user', id: 'sam' }

beforeEach(() => { resetWorld() })

describe('memoryWithdrawn @SC-2286', () => {
  it('is false for a session never given memory, and while Sam is alone in the conversation', async () => {
    world.people = ['sam', 'mia']
    expect(await memoryWithdrawn(worker(STOREFRONT, {}))).toBe(false)
    world.people = ['sam']
    expect(await memoryWithdrawn(worker(STOREFRONT))).toBe(false)
  })

  it('is true once Mia joins, for a worker in Storefront and for one in Payments, which she cannot read', async () => {
    world.people = ['sam', 'mia']
    expect(await memoryWithdrawn(worker(STOREFRONT))).toBe(true)
    expect(await memoryWithdrawn(worker(PAYMENTS))).toBe(true)
  })

  it('is true for a worker in Sam\'s own space too: no worker keeps memory once others are in the conversation', async () => {
    world.people = ['sam', 'mia']
    expect(await memoryWithdrawn(worker(SAMS_SPACE))).toBe(true)
  })

  it('is true for a Storefront worker whose run took a brief from Sam\'s Private channel, unmarked or not', async () => {
    world.people = ['sam', 'mia']
    world.operations = [{ workerSessionId: 'w-storefront', ran: true, place: 'person:sam' }]
    expect(await memoryWithdrawn(worker(STOREFRONT, {}))).toBe(true)
  })

  it('is false for that brief before a run took it, so its fresh session takes it', async () => {
    world.people = ['sam', 'mia']
    world.operations = [{ workerSessionId: 'w-storefront', ran: false, place: 'person:sam' }]
    expect(await memoryWithdrawn(worker(STOREFRONT, {}))).toBe(false)
  })

  it('reads only a true mark', () => {
    expect(heldMemory({ heldMemory: 'yes' })).toBe(false)
    expect(heldMemory(null)).toBe(false)
    expect(heldMemory({ heldMemory: true })).toBe(true)
  })
})

describe('afterPeopleJoined', () => {
  function deps(sessions: ReturnType<typeof worker>[], over: Partial<HeldMemoryDeps> = {}) {
    const stopped: [string, string, string][] = []
    const withheld: string[] = []
    const d: HeldMemoryDeps = {
      sessions: async () => sessions as never,
      withdrawn: memoryWithdrawn,
      running: async sessionId => [{ id: `op-${sessionId}`, authorisedById: 'sam' }],
      stop: async (conversationId, operationId, byUserId) => { stopped.push([conversationId, operationId, byUserId]) },
      activeTurn: async () => null,
      turnHeldMemory: async turnId => turnId === 'turn-with-memory',
      withholdTurn: conversationId => { withheld.push(conversationId); return true },
      outstandingFromTurns: async () => [],
      ...over,
    }
    return { d, stopped, withheld }
  }

  it('stops the running work of every worker whose memory is withdrawn, under its person, and no other', async () => {
    world.people = ['sam', 'mia']
    const { d, stopped } = deps([worker(STOREFRONT), worker(SAMS_SPACE), worker(PAYMENTS, {})])
    expect((await afterPeopleJoined('c1', d)).stopped).toEqual(['op-w-storefront', 'op-w-sam'])
    expect(stopped).toEqual([['c1', 'op-w-storefront', 'sam'], ['c1', 'op-w-sam', 'sam']])
  })

  it('stops nothing while the rule still allows it, and never throws', async () => {
    const { d, stopped } = deps([worker(STOREFRONT)])
    expect(await afterPeopleJoined('c1', d)).toEqual({ turnWithheld: false, stopped: [] })
    expect(stopped).toEqual([])
    await expect(afterPeopleJoined('c1', { ...d, sessions: async () => { throw new Error('down') }, activeTurn: async () => { throw new Error('down') } }))
      .resolves.toEqual({ turnWithheld: false, stopped: [] })
  })

  it('withholds the running turn that was built with Sam\'s memory, so none of its reply is written for Mia', async () => {
    world.people = ['sam', 'mia']
    const { d, withheld } = deps([], { activeTurn: async () => 'turn-with-memory' })
    expect((await afterPeopleJoined('c1', d)).turnWithheld).toBe(true)
    expect(withheld).toEqual(['c1'])
  })

  it('lets a running turn built without memory go on', async () => {
    world.people = ['sam', 'mia']
    const { d, withheld } = deps([], { activeTurn: async () => 'turn-plain' })
    expect((await afterPeopleJoined('c1', d)).turnWithheld).toBe(false)
    expect(withheld).toEqual([])
  })

  it('stops outstanding work a memory turn started, whose brief carries what it recalled, and no other', async () => {
    world.people = ['sam', 'mia']
    const { d, stopped } = deps([], {
      outstandingFromTurns: async () => [
        { id: 'op-recalled', turnId: 'turn-with-memory', authorisedById: 'sam' },
        { id: 'op-plain', turnId: 'turn-plain', authorisedById: 'sam' },
        { id: 'op-no-turn', turnId: null, authorisedById: 'sam' },
      ],
    })
    expect((await afterPeopleJoined('c1', d)).stopped).toEqual(['op-recalled'])
    expect(stopped).toEqual([['c1', 'op-recalled', 'sam']])
  })
})

describe('memoryWithdrawn for a worker of one part (work/workers/standingWorker.ts)', () => {
  it("leaves Sam's Private channel's own worker, unmarked, that ran his Private brief: only Sam reads what it serves", async () => {
    world.people = ['sam', 'mia']
    world.operations = [{ workerSessionId: 'w-storefront', ran: true, place: 'person:sam' }]
    expect(await memoryWithdrawn({ ...worker(STOREFRONT, {}), workerChannelId: 'ch-sam' })).toBe(false)
    // A session of the main part, as every one from before parts were kept apart reads, keeps the old treatment.
    expect(await memoryWithdrawn({ ...worker(STOREFRONT, {}), workerChannelId: null })).toBe(true)
  })

  it('still withdraws a Private channel worker that holds memory, once the rule refuses it', async () => {
    world.people = ['sam', 'mia']
    expect(await memoryWithdrawn({ ...worker(STOREFRONT), workerChannelId: 'ch-sam' })).toBe(true)
  })
})
