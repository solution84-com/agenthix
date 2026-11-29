/**
 * A read cut by a restart is run again held to the part its operation was routed to, as its first run was
 * (tools/partReach.ts; the unit's collaboration spec, section 6): one that reaches a place some reader of that part
 * cannot access is refused, not run.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ part: null as unknown, channelId: null as string | null, call: vi.fn(async (): Promise<unknown> => ({ tasks: [] })) }))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error {},
  prisma: {
    conversation: { findUnique: async () => ({ id: 'conv-1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'agent-1' }) },
    operation: { findUnique: async () => ({ channelId: h.channelId }), updateMany: vi.fn() },
  },
}))
vi.mock('../../../../server/controlplane/operations', () => ({ callOperation: h.call }))
vi.mock('../../../tools/mintTurnCapability', async () => {
  const { turnCapability } = await import('../../../../server/controlplane/__tests__/turnFixtures')
  return { mintTurnCapability: async (input: { turnId: string; actingUserId: string }) => turnCapability({ turnId: input.turnId, actingUserId: input.actingUserId, home: 'PROJECT', projectId: 'storefront' }) }
})
vi.mock('../../../taskThread/lead', () => ({ leadAgentId: async () => 'agent-1' }))
vi.mock('../../../store/operations', () => ({ addPlacesRead: vi.fn() }))
vi.mock('../../../members/parts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../members/parts')>()), partFilterOf: async () => h.part,
}))

import { partFilterFrom, WHOLE } from '../../../members/parts'
import { noteProjectRead, OUTSIDE_PART } from '../../../placesRead'
import { rerunAsAsker, type UncertainCall } from '../calls'

const access = new Map([['sam', new Set(['project:storefront', 'project:payments'])], ['mia', new Set(['project:storefront'])]])
const main = partFilterFrom(null, access, async () => access, async () => new Set(['project:storefront']))
const call: UncertainCall = { id: 'op-1', conversationId: 'conv-1', turnId: 'turn-1', toolName: 'list_tasks', authorisedById: 'sam', args: null }

beforeEach(() => {
  vi.clearAllMocks()
  h.part = main
  h.channelId = null
})

describe('a read run again after a restart', () => {
  it('is refused where it reaches Payments from the main part, which Mia reads and cannot access', async () => {
    const read: string[] = []
    h.call.mockImplementationOnce(async () => { noteProjectRead('payments'); read.push('payments'); return { tasks: [] } })
    await expect(rerunAsAsker(call, { projectId: 'payments' })).rejects.toThrow(OUTSIDE_PART)
    expect(read).toEqual([])
  })

  it('runs where every reader of its part can access what it reads', async () => {
    h.call.mockImplementationOnce(async () => { noteProjectRead('storefront'); return { tasks: ['SHOP-1'] } })
    expect(await rerunAsAsker(call, {})).toEqual({ tasks: ['SHOP-1'] })
  })

  it("runs for Payments' own channel, which only Sam reads, as that channel's call", async () => {
    h.channelId = 'ch-pay'
    const sam = new Map([['sam', access.get('sam')!]])
    h.part = partFilterFrom('ch-pay', sam, async () => sam, async () => new Set(['project:storefront', 'project:payments']))
    h.call.mockImplementationOnce(async () => { noteProjectRead('payments'); return { tasks: ['PAY-1'] } })
    expect(await rerunAsAsker(call, {})).toEqual({ tasks: ['PAY-1'] })
    expect((h.call.mock.calls[0] as unknown[])[1]).toMatchObject({ turn: { channelId: 'ch-pay' } })
  })

  it('does not run a tool nobody placed, and is as before where nothing is cut', async () => {
    await expect(rerunAsAsker({ ...call, toolName: 'read_anything' }, {})).rejects.toThrow()
    h.part = WHOLE
    h.call.mockImplementationOnce(async () => { noteProjectRead('payments'); return 'ok' })
    expect(await rerunAsAsker(call, {})).toBe('ok')
  })
})
