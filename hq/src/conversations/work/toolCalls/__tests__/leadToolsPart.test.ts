/**
 * answer_approval and cancel_operation, cut to the part the turn answers in (the unit's collaboration spec, section
 * 6; security rules 5 and 15): their descriptions list work by its title, so a main-conversation turn is told only of
 * work every member may see, and neither tool acts on work the turn's part may not be given.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, part: null as unknown, stop: vi.fn(async () => ({ stopped: true })) }))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    operation: {
      findMany: async ({ where }: { where: { state: { in: string[] } } }) => h.rows.filter(r => where.state.in.includes(r.state as string)),
      findFirst: async ({ where }: { where: { id: string } }) => h.rows.find(r => r.id === where.id) ?? null,
    },
  },
}))
vi.mock('../../../sealing', () => ({ openText: (t: string) => t }))
vi.mock('../../../readingRule', () => ({ requireConversationSpeaker: async () => {} }))
vi.mock('../../../members/parts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../members/parts')>()), partFilterOf: async () => h.part,
}))
vi.mock('../stop', () => ({ stopOperation: h.stop, WORK_NOT_FOUND: 'That work was not found' }))
vi.mock('../answer', () => ({ answerRequest: vi.fn(), NOTE_MAX_CHARS: 500 }))
vi.mock('../../../voice/readBack', () => ({ operationTitle: async () => '', readBackFirst: () => null, spokenInput: async () => null }))

import { partFilterFrom, WHOLE } from '../../../members/parts'
import { turnCapability } from '../../../../server/controlplane/__tests__/turnFixtures'
import { answerApprovalTool, cancelOperationTool, operationsOfPart } from '../leadTools'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const access = new Map([['sam', new Set([STOREFRONT, PAYMENTS])], ['mia', new Set([STOREFRONT])]])
const main = partFilterFrom(null, access, async () => access)
const samOnly = new Map([['sam', access.get('sam')!]])
const paymentsChannel = partFilterFrom('ch-pay', samOnly, async () => samOnly)
const capability = turnCapability({ actingUserId: 'sam', home: 'PROJECT', projectId: 'storefront' })
const signal = new AbortController().signal

beforeEach(() => {
  vi.clearAllMocks()
  h.rows = [
    { id: 'op-shop', title: 'List the open tasks', state: 'RUNNING', sourcePlaces: [STOREFRONT], channelId: null },
    { id: 'op-pay', title: 'Find the refund paid twice to Acme', state: 'WAITING_FOR_APPROVAL', sourcePlaces: [PAYMENTS], channelId: 'ch-pay' },
  ]
  h.part = main
})

describe('the operations a part may be told of', () => {
  const rows = [
    { id: 'a', sourcePlaces: [STOREFRONT], channelId: null },
    { id: 'b', sourcePlaces: [PAYMENTS], channelId: 'ch-pay' },
    { id: 'c', sourcePlaces: [PAYMENTS], channelId: null },
  ]

  it('are, in the main conversation, those of the main conversation whose places every member can access', () => {
    expect(operationsOfPart(rows, main).map(r => r.id)).toEqual(['a'])
  })

  it("are, in a place's channel, its own and the main conversation's its readers can all access", () => {
    expect(operationsOfPart(rows, paymentsChannel).map(r => r.id)).toEqual(['a', 'b', 'c'])
  })

  it('are all of them where nothing is cut', () => {
    expect(operationsOfPart(rows, WHOLE)).toHaveLength(3)
  })
})

describe('in the main conversation of Sam and Mia', () => {
  it("cancel_operation's description names no work of the Payments channel", async () => {
    const text = await cancelOperationTool.describe(capability)
    expect(text).toContain('op-shop: List the open tasks')
    expect(text).not.toContain('refund')
    expect(text).not.toContain('op-pay')
  })

  it("answer_approval is not offered for a request only the Payments channel holds, and its description names none", async () => {
    expect(await answerApprovalTool.offered(capability)).toBe(false)
    expect(await answerApprovalTool.describe(capability)).not.toContain('refund')
  })

  it('neither stops nor answers work the part may not be given: it is refused as work that does not exist', async () => {
    expect(await cancelOperationTool.run(capability, { operationId: 'op-pay' }, { signal })).toEqual({ status: 'refused', reason: 'That work was not found' })
    expect(await answerApprovalTool.run(capability, { operationId: 'op-pay', answer: 'decline' }, { signal })).toEqual({ status: 'refused', reason: 'That work was not found' })
    expect(h.stop).not.toHaveBeenCalled()
  })

  it('stops work the part may be given', async () => {
    expect(await cancelOperationTool.run(capability, { operationId: 'op-shop' }, { signal })).toMatchObject({ status: 'done' })
  })
})

describe("in the Payments channel's own turn", () => {
  it('both tools list and act on its work', async () => {
    h.part = paymentsChannel
    const inChannel = { ...capability, channelId: 'ch-pay' }
    expect(await cancelOperationTool.describe(inChannel)).toContain('op-pay: Find the refund paid twice to Acme')
    expect(await answerApprovalTool.offered(inChannel)).toBe(true)
    expect(await cancelOperationTool.run(inChannel, { operationId: 'op-pay' }, { signal })).toMatchObject({ status: 'done' })
  })
})
