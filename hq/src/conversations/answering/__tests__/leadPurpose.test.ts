/**
 * The lead's decision call is resolved as the light model is and recorded under a usage purpose of its own (plan task
 * 7.39): reports count a shared conversation's decisions apart from voice's listening.
 */
import { describe, expect, it, vi } from 'vitest'

const asked: string[] = []
vi.mock('wasp/server', () => ({
  prisma: { conversationMessage: { findMany: async () => [{ body: JSON.stringify({ text: 'can someone check checkout?' }), sourcePlaces: [], channelId: null, role: 'PERSON', authorId: 'sam' }] } },
}))
vi.mock('../../sealing', () => ({ openJson: (v: string) => JSON.parse(v) }))
vi.mock('../../access/talkingModel', () => ({ talkingRequest: async (_ref: unknown, _user: unknown, purpose: string) => { asked.push(purpose); return { purpose, place: { kind: 'organisation' } } } }))
vi.mock('../../../routing/resolver', () => ({ resolve: async (req: { purpose: string }) => ({ ok: true, resolution: { purpose: req.purpose, basis: 'ESTIMATED', billingProfileId: 'bp' } }) }))
vi.mock('../../../routing/reaching', () => ({ hqCallAccess: async () => ({ model: 'fast', provider: 'p' }) }))

import { askLead } from '../lead'

describe("the lead's call", () => {
  it('resolves on the light model\'s branch and is costed under its own purpose', async () => {
    let costing: { purpose: string } | undefined
    const model = { complete: async ({ access }: { access: { costing?: { purpose: string } } }) => { costing = access.costing; return { text: '{"answer": []}' } } }
    const part = { sees: () => true } as never
    await askLead({ model } as never, { id: 'conv' } as never, 'sam', [{ id: 'kernel', handle: 'kernel', name: 'Kernel', role: null }] as never, ['m1'], part)
    expect(asked).toEqual(['listener'])
    expect(costing?.purpose).toBe('lead')
  })
})
