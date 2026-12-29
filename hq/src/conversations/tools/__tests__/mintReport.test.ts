/**
 * A report turn reads as the person whose work it reports (the unit's collaboration safeguards, section 7), in the
 * place that person acts in; a report of no one's work, or for someone no longer in the conversation, reads as before.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ members: new Set<string>(['sam', 'leo']) }))
vi.mock('wasp/server', () => ({
  prisma: {
    agent: { findUnique: async () => ({ id: 'a1', approval: 'ask', allowedTools: [], allowedBashPatterns: [] }) },
    task: { findUnique: async () => null },
    user: { findUnique: async () => null },
  },
}))
vi.mock('../../members/standing', () => ({ stillInConversation: async (_c: string, id: string) => state.members.has(id) }))
const placeFor = vi.hoisted(() => vi.fn(async (_c: unknown, asker: string | null) => (asker === 'leo'
  ? { home: 'PERSON', boundary: { type: 'user', id: 'leo' }, projectId: null, taskId: null }
  : { home: 'PROJECT', boundary: { type: 'project', id: 'storefront' }, projectId: 'storefront', taskId: null })))
vi.mock('../turnPlace', () => ({ turnPlaceFor: placeFor }))
vi.mock('../../../agents/overrides/agentOverrideService', () => ({ runPermissions: async () => ({}) }))
vi.mock('../../../agents/permissions/effectivePermissions', () => ({ capabilityPermissions: () => ({ tools: [] }) }))
vi.mock('../../../computers/settings', () => ({ withheldComputerTools: async () => [] }))
vi.mock('../../../projects/membership', () => ({ projectStanding: async () => 'member' }))

import { mintTurnCapability } from '../mintTurnCapability'

const conversation = { id: 'c1', home: 'PROJECT' as const, projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'a1' }
const report = (reportForUserId?: string) => mintTurnCapability({ conversation, turnId: 't1', agentId: 'a1', actingUserId: null, trigger: 'REPORT', ...(reportForUserId ? { reportForUserId } : {}) })

beforeEach(() => { state.members = new Set(['sam', 'leo']); placeFor.mockClear() })

describe('a report turn', () => {
  it("of Leo's results in a conversation Sam opened is minted for Leo, in the place Leo acts in", async () => {
    const capability = await report('leo')
    expect(capability.readerUserId).toBe('leo')
    expect(capability.actingUserId).toBeNull()
    expect(placeFor).toHaveBeenCalledWith(conversation, 'leo')
    expect(capability.home).toBe('PERSON')
  })

  it("of no one's work reads as the opener, as before", async () => {
    const capability = await report()
    expect(capability.readerUserId).toBe('sam')
    expect(placeFor).toHaveBeenCalledWith(conversation, null)
  })

  it('for someone no longer in the conversation reads as before', async () => {
    state.members.delete('leo')
    expect((await report('leo')).readerUserId).toBe('sam')
  })

  it("is never read as someone else in a task's conversation", async () => {
    const task = { ...conversation, home: 'TASK' as const, taskId: 'task1' }
    const capability = await mintTurnCapability({ conversation: task, turnId: 't1', agentId: 'a1', actingUserId: null, trigger: 'REPORT', reportForUserId: 'leo' })
    expect(capability.readerUserId).toBeNull()
  })
})
