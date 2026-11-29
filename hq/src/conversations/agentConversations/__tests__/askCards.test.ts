/**
 * The asks of a task as cards on it (the unit's agent conversations spec): no word of the question or the answer, the
 * asked agent's place only for a viewer who can access it, why an ask failed only for its person while they can, and
 * an ask stored in a state of the removed held answer read as what became of it for the run. The database is a fake.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const asks = new Map<string, Record<string, unknown>>()
  const access = new Map<string, Set<string>>()
  const prisma = {
    agentAsk: { findMany: async ({ where }: { where: { askingTaskId: string } }) => [...asks.values()].filter(a => a.askingTaskId === where.askingTaskId) },
    task: { findUnique: async () => ({ projectId: 'shop' }) },
    agent: { findMany: async () => [{ id: 'kernel', name: 'Kernel' }, { id: 'architect', name: 'Architect' }] },
    user: { findMany: async () => [{ id: 'mia', displayName: 'Mia' }] },
    conversationMember: { findMany: async () => [{ conversationId: 'c1' }] },
    project: { findUnique: async () => ({ name: 'Storefront' }) },
  }
  return { HttpError, prisma, asks, access }
})

vi.mock('wasp/server', () => ({ prisma: h.prisma, HttpError: h.HttpError }))
vi.mock('../../members/placeAccess', () => ({ canAccessPlace: async (place: string, userId: string) => h.access.get(userId)?.has(place) ?? false }))
vi.mock('../../../projects/membership', () => ({ projectStanding: async (_p: string, userId: string) => (userId === 'outsider' ? 'none' : 'works') }))

import { getAgentAskCards } from '../askCards'

const mia = { user: { id: 'mia' } }
const sam = { user: { id: 'sam' } }

beforeEach(() => {
  h.asks.clear()
  h.asks.set('ask-1', {
    id: 'ask-1', state: 'ANSWERED', personId: 'mia', askingTaskId: 't1', conversationId: 'c1', askingAgentId: 'kernel', askedAgentId: 'architect',
    place: 'project:shop', askingPlace: 'project:shop', answerMessageId: 'answer-1', failureReason: null, createdAt: new Date(),
  })
  h.access.set('mia', new Set(['project:shop']))
  h.access.set('sam', new Set(['project:shop']))
})

describe('the card on the task @SC-2293', () => {
  it('carries no word of the question or the answer, and offers nothing to answer', async () => {
    const [forMia] = await getAgentAskCards({ taskId: 't1' }, mia)
    expect(forMia).toMatchObject({ state: 'ANSWERED', place: 'Storefront', line: 'Kernel asked Architect in Storefront, and carried on with the answer.' })
    expect(Object.keys(forMia).sort()).toEqual(['askedAgent', 'askedAt', 'askingAgent', 'conversationId', 'failure', 'id', 'line', 'person', 'place', 'state'])
  })

  it('names the place only to a viewer who can access it', async () => {
    h.access.set('leo', new Set())
    const [forLeo] = await getAgentAskCards({ taskId: 't1' }, { user: { id: 'leo' } })
    expect(forLeo.place).toBeNull()
    expect(forLeo.line).not.toContain('Storefront')
  })

  it('says why an ask was not answered only to its person, while they can access the asked place', async () => {
    Object.assign(h.asks.get('ask-1')!, { state: 'FAILED', failureReason: 'no_model' })
    const [forMia] = await getAgentAskCards({ taskId: 't1' }, mia)
    expect(forMia.failure).toEqual({ reason: 'no_model', text: expect.stringContaining('no working model') })
    const [forSam] = await getAgentAskCards({ taskId: 't1' }, sam)
    expect(forSam.failure).toBeNull()
    h.access.set('mia', new Set())
    const [miaWithoutAccess] = await getAgentAskCards({ taskId: 't1' }, mia)
    expect(miaWithoutAccess.failure).toBeNull()
  })

  it('reads a reason this version does not know as a failed run, and gives none for an ask that did not fail', async () => {
    Object.assign(h.asks.get('ask-1')!, { state: 'FAILED', failureReason: 'from a later version' })
    expect((await getAgentAskCards({ taskId: 't1' }, mia))[0].failure?.reason).toBe('run_failed')
    Object.assign(h.asks.get('ask-1')!, { state: 'CANCELLED', failureReason: 'no_model' })
    expect((await getAgentAskCards({ taskId: 't1' }, mia))[0].failure).toBeNull()
  })

  it.each([['HELD', 'CANCELLED'], ['KEPT_OUT', 'CANCELLED'], ['LET_IN', 'ANSWERED']])(
    'an ask stored as %s, from before the held answer was removed, reads as %s',
    async (stored, shown) => {
      Object.assign(h.asks.get('ask-1')!, { state: stored, place: 'project:pay' })
      const [card] = await getAgentAskCards({ taskId: 't1' }, mia)
      expect(card.state).toBe(shown)
      expect(card.place).toBeNull()
    },
  )

  it('is refused to someone who cannot see the task', async () => {
    await expect(getAgentAskCards({ taskId: 't1' }, { user: { id: 'outsider' } })).rejects.toMatchObject({ statusCode: 404 })
  })
})
