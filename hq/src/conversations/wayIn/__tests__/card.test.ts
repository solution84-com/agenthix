/**
 * When hq writes the way-in card, and what it carries (safeguards, section 7): only from hq's own facts at the refusal,
 * only for an asker who works in the project, and labelled with that project so only its readers see it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  standing: 'works' as 'works' | 'reads' | 'none',
  assigned: false,
  places: [{ key: 'SHOP', type: 'project', id: 'storefront', name: 'Storefront' }] as Array<{ key: string; type: string; id: string; name: string }>,
  written: [] as Array<Record<string, unknown>>,
  deactivated: false,
}))

vi.mock('wasp/server', () => ({
  prisma: {
    user: { findUnique: async () => ({ deactivatedAt: state.deactivated ? new Date() : null }) },
    projectAgent: { findUnique: async () => (state.assigned ? { agentId: 'kernel' } : null) },
    agent: { findUnique: async () => ({ id: 'kernel' }), findUniqueOrThrow: async () => ({ name: 'Kernel' }) },
    conversationMessage: { findMany: async () => state.written.map(w => ({ body: JSON.stringify(w.body) })) },
  },
}))
vi.mock('../../sealing', () => ({ openJson: (v: string) => JSON.parse(v) }))
vi.mock('../../../projects/membership', () => ({ projectStanding: async () => state.standing }))
vi.mock('../../work/boundaries', () => ({ placesNamed: async () => state.places }))
vi.mock('../../members/agentProjects', () => ({ bringInCandidates: async () => [{ agentId: 'ledger', name: 'Ledger', inConversation: false }] }))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: () => {} } }))
vi.mock('../../../server/utils/logger', () => ({ Logger: class { warn() {} } }))
vi.mock('../../store/messages', () => ({
  appendMessage: async (input: Record<string, unknown>) => { state.written.push(input); return { message: { id: `m${state.written.length}` } } },
}))

import { offerWayIn } from '../card'

const capability = { conversationId: 'conv', turnId: 'turn-1', actingUserId: 'sam', home: 'PERSON' as const }

beforeEach(() => {
  state.standing = 'works'; state.assigned = false; state.deactivated = false; state.written.length = 0
  state.places = [{ key: 'SHOP', type: 'project', id: 'storefront', name: 'Storefront' }]
})

describe('the way-in card', () => {
  it('is labelled with the refused project, in the refused turn, with the words and candidates hq knows', async () => {
    expect(await offerWayIn(capability, 'kernel', 'the Storefront project')).toBe('m1')
    expect(state.written[0]).toMatchObject({
      role: 'PLATFORM', kind: 'NOTICE', turnId: 'turn-1', alsoFrom: ['project:storefront'], onlyFrom: true,
      body: { text: "Kernel can't access Storefront. Add Kernel to Storefront?", wayIn: { state: 'offered', askerId: 'sam', bringIn: [{ agentId: 'ledger', name: 'Ledger' }] } },
    })
  })

  it('is not written when the asker reads or cannot access the project, has left, or the agent is already in it', async () => {
    for (const set of [() => { state.standing = 'reads' }, () => { state.standing = 'none' }, () => { state.deactivated = true }, () => { state.assigned = true }]) {
      beforeEachReset(); set()
      expect(await offerWayIn(capability, 'kernel', 'Storefront')).toBeNull()
    }
    expect(state.written).toEqual([])
  })

  it('is not written for words naming someone\'s space, several projects, or nothing', async () => {
    for (const places of [[], [{ key: 'personal', type: 'user', id: 'sam', name: 'your space' }], [{ key: 'A', type: 'project', id: 'a', name: 'A' }, { key: 'B', type: 'project', id: 'b', name: 'A' }]]) {
      state.places = places
      expect(await offerWayIn(capability, 'kernel', 'x')).toBeNull()
    }
  })

  it('is written once per turn, whatever projects the turn names, and never for a reply that acts for no one or a task\'s conversation', async () => {
    for (const [id, name] of [['storefront', 'Storefront'], ['lab', 'Lab'], ['payments', 'Payments']]) {
      state.places = [{ key: id!, type: 'project', id: id!, name: name! }]
      await offerWayIn(capability, 'kernel', name!)
    }
    expect(await offerWayIn(capability, 'kernel', 'Storefront')).toBeNull()
    expect(await offerWayIn({ ...capability, actingUserId: null }, 'kernel', 'Storefront')).toBeNull()
    expect(await offerWayIn({ ...capability, home: 'TASK' as never }, 'kernel', 'Storefront')).toBeNull()
    expect(state.written).toHaveLength(1)
  })
})

function beforeEachReset(): void {
  state.standing = 'works'; state.assigned = false; state.deactivated = false
}
