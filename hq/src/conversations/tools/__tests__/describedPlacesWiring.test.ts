/**
 * What start_work and create_task describe, cut to the turn's part (task 7.37; the unit's collaboration spec,
 * section 6): a description never names a workspace of a place some reader of the part cannot access. The place's key
 * and name stay, so a main turn can still hand work there; its workspaces are named only in that place's own part.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const part = vi.hoisted(() => ({ readers: new Map<string, Set<string>>() }))

vi.mock('wasp/server', async importOriginal => ({ ...(await importOriginal<typeof import('wasp/server')>()), prisma: {} }))
vi.mock('../../../agents/dispatchService', () => ({}))
vi.mock('../../../computers/settings', () => ({ withheldComputerTools: vi.fn(async () => []) }))
vi.mock('../../../sessions/siteRuntimeStore', () => ({}))
vi.mock('../../work/boundaries', async importOriginal => ({
  ...(await importOriginal<typeof import('../../work/boundaries')>()),
  admittedBoundaries: vi.fn(async () => [
    { key: 'personal', type: 'user', id: 'sam', name: 'your space' },
    { key: 'SHOP', type: 'project', id: 'storefront', name: 'Storefront' },
    { key: 'PAY', type: 'project', id: 'payments', name: 'Payments' },
  ]),
  unassignedInConversation: vi.fn(async () => []),
}))
vi.mock('../../../models-settings/startWorkModels', () => ({ describeWorkerModels: vi.fn(async () => []) }))
// Each place's workspace, named after the place, so a description shows which places it was given.
vi.mock('../../../branches/leadWorkspaces', () => {
  const lines = async (places: { id: string }[]) => places.map(p => `- workspace ${p.id}-code (workspaceId ws-${p.id})`)
  return { workerWorkspaceLines: vi.fn(lines), workspaceLines: vi.fn(lines) }
})
vi.mock('../../members/parts', async importOriginal => {
  const actual = await importOriginal<typeof import('../../members/parts')>()
  return {
    ...actual,
    partFilterOf: vi.fn(async (_conversation: string, channelId: string | null) => {
      const readers = channelId === 'ch-pay' ? new Map([['sam', part.readers.get('sam')!]]) : part.readers
      return actual.partFilterFrom(channelId, readers, async () => readers)
    }),
  }
})

import { createStartWorkTool } from '../../work/workers/startWork'
import { createTaskTool } from '../../work/tasks/createTaskTool'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'

const startWork = createStartWorkTool({ moveOn: () => {} })
const mainTurn = turnCapability({ home: 'PROJECT', projectId: 'storefront', actingUserId: 'sam' })

beforeEach(() => {
  part.readers = new Map([
    ['sam', new Set(['person:sam', 'project:storefront', 'project:payments'])],
    ['mia', new Set(['person:mia', 'project:storefront'])],
  ])
})

describe.each([
  ['start_work', (c: typeof mainTurn) => startWork.describe(c)],
  ['create_task', (c: typeof mainTurn) => createTaskTool.describe(c)],
])('%s, described to a turn in a part', (_name, describe_) => {
  it("never names a workspace of Payments to the main part, which Mia reads and cannot access it", async () => {
    const text = await describe_(mainTurn)
    expect(text).toContain('storefront-code')
    expect(text).not.toContain('payments-code')
    expect(text).not.toContain('ws-payments')
    // Nor Sam's own space's, which only Sam can access.
    expect(text).not.toContain('sam-code')
  })

  it("names them in Payments' own part, which only Sam reads", async () => {
    const text = await describe_({ ...mainTurn, channelId: 'ch-pay' })
    expect(text).toContain('payments-code')
    expect(text).toContain('storefront-code')
  })
})

describe("start_work's places themselves", () => {
  it('still names Payments by key and name to the main part, so work can be handed there', async () => {
    const text = await startWork.describe(mainTurn)
    expect(text).toContain('- PAY: the Payments project')
  })
})
