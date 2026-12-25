/**
 * Shared by the AgentEngine container-mount tests (AgentEngine.workspaceMounts,
 * .boundaryKeys, .runBoundary and .locationMode): the mocks their `vi.mock`
 * factories hand out, the run and session fixtures, and the set-up each test
 * starts from. Each test file reaches the mocks through
 * `await vi.hoisted(() => import('./agentEngineMountsHarness'))`, so its
 * factories and its tests share one instance.
 */
import { vi } from 'vitest'
import type { RunContextPayload } from '@agenthix/core'

export const h = {
  resolveAgentContext: vi.fn(),
  verifyHqToken: vi.fn(),
  storeListWorkspacesByOwner: vi.fn(),
  ensureRunning: vi.fn(),
  stopAgent: vi.fn(),
  callHqData: vi.fn(),
  // Captured by the NativeRuntime and AgentPromptBuilder mocks in each test file, so tests
  // can inspect exactly what the engine handed the run and the prompt builder.
  lastRunContext: null as any,
  lastPromptArg: null as any,
  mockPrisma: {
    agentRun: { findUnique: vi.fn(), update: vi.fn() },
    agentSession: { update: vi.fn(), findUnique: vi.fn() },
    transcriptEntry: { count: vi.fn(), create: vi.fn(), createMany: vi.fn() },
    toolCallLog: { findMany: vi.fn() },
  },
}

// resolvePrimaryLocation is mocked per-test via a settable ref, since
// each test needs a different primary location shape.
export const primaryLocRef: { current: any } = { current: null }

export function mockAgentRun(overrides: Record<string, unknown> = {}) {
  h.mockPrisma.agentRun.findUnique.mockResolvedValue({
    id: 'run-1', status: 'PENDING', sessionId: 'sess-1', agentId: 'agent-1',
    taskId: null, inputText: 'hi', approvedManifest: { tools: [], bashPatterns: [], approvedAt: 't' },
    ...overrides,
  })
  h.mockPrisma.agentRun.update.mockResolvedValue(undefined)
}

// runtime: 'opencode' + AGENT_CONTAINER_ISOLATION=true (set by resetMountMocks
// below) is a test seam, not a supported production pairing — container
// isolation is exercised here purely to drive AgentEngine's container-prep and mount
// logic without pulling in ClaudeSDKRuntime's SDK dependencies.
export const AGENT_FIXTURE = {
  id: 'agent-1', handle: 'test-agent', name: 'Test Agent', role: 'worker',
  defaultModel: 'claude-x', runtime: 'opencode', approval: 'bypassed',
  allowedTools: [], allowedBashPatterns: [], isKernel: false,
}
export const CHAT_WORKSPACE_SESSION_FIXTURE = {
  id: 'sess-1', userId: 'u1', model: null,
  primaryOwnerType: 'user', primaryOwnerId: 'u1', primaryWorkspaceId: 'ws-missing',
  taskId: null, sessionType: 'chat',
}
export const TASK_SESSION_FIXTURE = {
  id: 'sess-1', userId: 'u1', model: null,
  primaryOwnerType: 'project', primaryOwnerId: 'p1', primaryWorkspaceId: null,
  taskId: 't1', sessionType: 'task',
}
// No workspaceId → no primary workspace slug to resolve, and 'user' owner slug
// resolution needs no DB call — keeps these invoker-mapping fixtures simple to satisfy.
export const CHAT_NO_WORKSPACE_SESSION_FIXTURE = {
  id: 'sess-1', userId: 'u1', model: null,
  primaryOwnerType: 'user', primaryOwnerId: 'u1', primaryWorkspaceId: null,
  taskId: null, sessionType: 'chat',
}
export function chatDispatchContext(overrides: Partial<RunContextPayload> = {}): RunContextPayload {
  return {
    agent: AGENT_FIXTURE as any,
    chat: { sessionContext: null },
    mounts: { ownerSlugs: {} },
    riskRules: null,
    packages: {
      agent: { kind: 'agent', key: 'agent-1', digest: 'a'.repeat(64) },
      org: null,
      platform: { kind: 'platform', key: 'platform', digest: 'b'.repeat(64) },
    },
    ...overrides,
  }
}
export function taskDispatchContext(overrides: Partial<RunContextPayload> = {}): RunContextPayload {
  return {
    agent: AGENT_FIXTURE as any,
    task: {
      taskId: 't1', taskKey: 'WEB-42', title: 'Title', description: 'Desc',
      projectId: 'p1', projectName: 'Project', projectSlug: 'web', boardName: 'Board',
      columns: 'columns',
    },
    mounts: { ownerSlugs: { p1: 'web' } },
    riskRules: null,
    packages: {
      agent: { kind: 'agent', key: 'agent-1', digest: 'a'.repeat(64) },
      org: null,
      platform: { kind: 'platform', key: 'platform', digest: 'b'.repeat(64) },
    },
    ...overrides,
  }
}

export const DEFAULT_CLAIMS = {
  sessionId: 'sess-1', agentId: 'agent-1', projectId: null, taskId: null, siteId: 'site-1',
  userId: 'u1', workspaceId: null, role: null,
  permissions: { bypassed: true, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
  exp: Math.floor(Date.now() / 1000) + 900,
}

/** The state every container-mount test starts from (the outer describe's beforeEach). */
export function resetMountMocks(): void {
  vi.clearAllMocks()
  process.env.AGENT_CONTAINER_ISOLATION = 'true'
  h.mockPrisma.toolCallLog.findMany.mockResolvedValue([])
  // ADR-0057: the mount set is the owner's whole storage, so EVERY run reads
  // the owner's workspaces — not only a task run. Default to none; tests that
  // care set their own.
  h.storeListWorkspacesByOwner.mockResolvedValue([])
  h.ensureRunning.mockResolvedValue('agenthix-test-agent')
  h.stopAgent.mockResolvedValue({ allRemoved: true })
  h.verifyHqToken.mockResolvedValue(DEFAULT_CLAIMS)
  // No session row unless a test supplies one (clearAllMocks keeps a value set earlier).
  h.mockPrisma.agentSession.findUnique.mockResolvedValue(null)
  h.callHqData.mockResolvedValue(undefined)
}
