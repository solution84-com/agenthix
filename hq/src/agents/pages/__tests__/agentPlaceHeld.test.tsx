// @vitest-environment jsdom
/** An agent's page that holds an old answer says so over its sections, and Usage says when it could not be read. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook } from '@testing-library/react'

type Read = { data?: unknown; error?: unknown; dataUpdatedAt?: number }
const h = vi.hoisted(() => ({ reads: {} as Record<string, Read> }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  getAgentByHandle: 'getAgentByHandle', getAgentPlace: 'getAgentPlace', getAgentUsage: 'getAgentUsage',
  useQuery: (q: string) => ({ data: undefined, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn(), isLoading: false, ...h.reads[q] }),
}))
for (const [path, name] of [
  ['../place/AgentNowTool', 'AgentNowTool'], ['../place/AgentProjectsTool', 'AgentProjectsTool'], ['../place/AgentRunsTool', 'AgentRunsTool'],
  ['../place/AgentUsageTool', 'AgentUsageTool'], ['../place/AgentInstructionsTool', 'AgentInstructionsTool'], ['../place/AgentSettingsTool', 'AgentSettingsTool'],
  ['../../../assets/pages/agent/AgentSkillsTool', 'AgentSkillsTool'], ['../../../memory/screen/pages/AgentMemoryTool', 'AgentMemoryTool'],
  ['../../../pins/components/PinButton', 'PinButton'],
] as const) vi.doMock(path, () => ({ [name]: () => null }))
vi.doMock('../../useAgentModelLine', () => ({ useAgentModelLine: () => () => 'Any' }))

const { useAgentPlace } = await import('../place/useAgentPlace')

const down = new TypeError('Failed to fetch')
const old = () => Date.now() - 300_000
const totals = { runCount: 1, costUsd: 1 }
const view = { agent: { id: 'a1', name: 'Kernel', handle: 'kernel', avatarUrl: null, role: null }, now: { needsYouCount: 0, runningCount: 0 }, projects: [], recentRuns: { runs: [] }, yourNarrowing: null, canManage: false }

const place = () => renderHook(() => useAgentPlace('kernel')).result.current.place!
const notice = () => render(<>{place().notice}</>).container.textContent
const usage = () => place().toolGroups[0]!.tools.find(t => t.id === 'usage')!.count

beforeEach(() => {
  h.reads = { getAgentByHandle: { data: { id: 'a1' } }, getAgentPlace: { data: view }, getAgentUsage: { data: { yours: totals, organisation: totals } } }
})

describe('an agent’s page when a later read fails @SC-1930 @SC-1929', () => {
  it.each(['getAgentPlace', 'getAgentUsage'])('%s: says how old what it shows is', (q) => {
    expect(notice()).toBe('')
    h.reads[q] = { ...h.reads[q], error: down }
    expect(notice()).toBe('')
    h.reads[q] = { ...h.reads[q], dataUpdatedAt: old() }
    expect(notice()).toContain('Not up to date')
  })

  it('Usage says it could not be read, never nothing', () => {
    h.reads.getAgentUsage = {}
    expect(usage()).toBeUndefined()
    h.reads.getAgentUsage = { error: down }
    expect(usage()).toBe('could not be read')
  })
})
