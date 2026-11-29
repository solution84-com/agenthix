/**
 * A call a person approved is held to the part its operation was routed to, as a turn's own calls are
 * (coordinator/partTools.ts; adr-0206): an approval never runs a tool that part is not offered, and the conversation's
 * own tools it runs read for that part.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  part: null as unknown, channelId: null as string | null, call: vi.fn(async () => ({ tasks: [] })),
  own: null as null | { run: ReturnType<typeof vi.fn> }, addRead: vi.fn(),
}))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error {},
  prisma: {
    conversation: { findUnique: async () => ({ id: 'conv-1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'agent-1' }) },
    operation: { findUnique: async () => ({ channelId: h.channelId, title: 'x' }) },
  },
}))
vi.mock('../../../../server/controlplane/operations', () => ({ callOperation: h.call }))
vi.mock('../../../tools/mintTurnCapability', async () => {
  const { turnCapability } = await import('../../../../server/controlplane/__tests__/turnFixtures')
  return { mintTurnCapability: async (input: { turnId: string; actingUserId: string }) => turnCapability({ turnId: input.turnId, actingUserId: input.actingUserId, home: 'PROJECT', projectId: 'storefront' }) }
})
vi.mock('../../../taskThread/lead', () => ({ leadAgentId: async () => 'agent-1' }))
vi.mock('../registryLater', () => ({ toolNamed: async () => h.own }))
vi.mock('../../../store/operations', () => ({ addPlacesRead: h.addRead }))
vi.mock('../../../sealing', () => ({ openText: (t: string) => t }))
vi.mock('../../../members/parts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../members/parts')>()), partFilterOf: async () => h.part,
}))

import { NOT_PLACED } from '../../../coordinator/partTools'
import { partFilterFrom, WHOLE } from '../../../members/parts'
import { runApprovedCall, type ApprovedCall } from '../runApproved'

const access = new Map([['sam', new Set(['project:storefront'])], ['mia', new Set(['project:storefront'])]])
const shared = partFilterFrom(null, access, async () => access)
const samOnly = new Map([['sam', access.get('sam')!]])
const call = (toolName: string): ApprovedCall => ({ operationId: 'op-1', conversationId: 'conv-1', turnId: 'turn-1', toolName, args: {} })

beforeEach(() => {
  vi.clearAllMocks()
  h.part = shared
  h.channelId = null
  h.own = null
})

describe('a call a person approved', () => {
  it('runs a tool whose reads are placed, and adds what it read to its operation', async () => {
    expect(await runApprovedCall(call('update_task'), 'sam')).toMatchObject({ state: 'COMPLETED' })
    expect(h.call).toHaveBeenCalledTimes(1)
    expect(h.addRead).toHaveBeenCalledWith(expect.anything(), 'op-1', expect.anything())
  })

  it('does not run a tool nobody placed: what it would read is unknown', async () => {
    expect(await runApprovedCall(call('read_anything'), 'sam')).toEqual({ state: 'FAILED', error: `read_anything ${NOT_PLACED}` })
    expect(h.call).not.toHaveBeenCalled()
  })

  it("does not run what is one person's alone where others read the operation's part", async () => {
    h.own = { run: vi.fn(async () => ({ status: 'done', operationId: 'op-1', result: 'Sam likes tea' })) }
    expect(await runApprovedCall(call('recall'), 'sam')).toMatchObject({ state: 'FAILED' })
    expect(h.own.run).not.toHaveBeenCalled()
  })

  it("runs the conversation's own tool for the channel its operation was routed to", async () => {
    h.part = partFilterFrom('ch-pay', samOnly, async () => samOnly)
    h.channelId = 'ch-pay'
    h.own = { run: vi.fn(async () => ({ status: 'done', operationId: 'op-1', result: 'ok' })) }
    await runApprovedCall(call('recall'), 'sam')
    expect(h.own.run.mock.calls[0]![0]).toMatchObject({ channelId: 'ch-pay', actingUserId: 'sam' })
  })

  it('is held where it runs to what every reader of its part can access: an approved change in Payments from the main part is not made', async () => {
    const { noteProjectRead, OUTSIDE_PART } = await import('../../../placesRead')
    const changed: string[] = []
    h.part = partFilterFrom(null, access, async () => access, async () => new Set(['project:storefront']))
    h.call.mockImplementationOnce(async () => { noteProjectRead('payments'); changed.push('payments'); return { tasks: [] } })
    const ended = await runApprovedCall(call('update_task'), 'sam')
    expect(ended).toMatchObject({ state: 'FAILED' })
    expect((ended as { error: string }).error).toContain(OUTSIDE_PART)
    expect(changed).toEqual([])
  })

  it('is as before where nothing is cut', async () => {
    h.part = WHOLE
    expect(await runApprovedCall(call('read_anything'), 'sam')).toMatchObject({ state: 'COMPLETED' })
  })
})
