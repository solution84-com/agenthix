/**
 * Shared by the dispatch handler tests (dispatchHandler*.test.ts): the mocks
 * their `vi.mock` factories hand out, the dispatch fixtures, and the set-up each
 * test starts from. Each test file reaches the mocks through
 * `await vi.hoisted(() => import('./dispatchHandlerHarness'))`, so its factories
 * and its tests share one instance.
 */
import { vi } from 'vitest'

export const mockAgentRunCreate = vi.fn()
export const mockAgentRunFindFirst = vi.fn()
export const mockAgentRunFindUnique = vi.fn()
export const mockAgentRunUpdate = vi.fn()
export const mockAgentSessionUpsert = vi.fn()
export const mockTranscriptEntryCreate = vi.fn()

export const mockEngineRun = vi.fn()
export const mockEngineCancelRun = vi.fn()
export const mockEngineSteerRun = vi.fn()

export const mockStopAgent = vi.fn()

export const mockSiteStreamStatus = vi.fn()
export const mockSiteStreamStream = vi.fn()

export const mockBuildChatSections = vi.fn()
export const mockBuildTaskSections = vi.fn()

export const AGENT_CONFIG = {
  id: 'agent-1', name: 'Agent', handle: 'agent-1-handle', role: null,
  runtime: 'claude-sdk', approval: 'bypassed', defaultModel: 'claude-sonnet-5',
  allowedTools: null, allowedBashPatterns: null, isKernel: false,
}

export const CONTEXT = {
  agent: AGENT_CONFIG,
  chat: { sessionContext: null },
  mounts: { ownerSlugs: {} },
  riskRules: null,
  credential: null,
  packages: {
    agent: { kind: 'agent', key: 'agent-1', digest: 'a'.repeat(64) },
    org: null,
    platform: { kind: 'platform', key: 'platform', digest: 'b'.repeat(64) },
  },
}

export const CHAT_DISPATCH_PARAMS = {
  kind: 'chat',
  startedBy: 'person',
  capabilityJwt: 'jwt-1',
  session: {
    id: 'sess-1', sessionKey: 'key-1', agentId: 'agent-1', userId: 'user-1',
    sessionType: 'chat', taskId: null, title: null, model: null, metadata: {},
    primaryOwnerType: null, primaryOwnerId: null, primaryWorkspaceId: null, runtime: 'claude-sdk',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  inputText: 'hello',
  model: 'claude-sonnet-5',
  hideUserMessage: false,
  context: CONTEXT,
  runLimits: { timeLimitMinutes: 60, turnLimit: 100 },
}

/** The state every dispatch handler test starts from (each file's top-level beforeEach). */
export function resetDispatchMocks(): void {
  vi.clearAllMocks()
  mockAgentSessionUpsert.mockResolvedValue({})
  mockAgentRunCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'run-1', ...data }))
  mockAgentRunFindFirst.mockResolvedValue(null)
}
