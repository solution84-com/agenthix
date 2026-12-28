/**
 * The launch of an answering run, at runLaunch's own seam (the unit's agent conversations spec, security rules 1 and
 * 5): AgentEngine.run end to end with the container manager and what the launch calls replaced at their module
 * boundary, as AgentEngine.workspaceMounts.test.ts does. For a session of type `answer` with the answering claim, the
 * key the launch hands the container manager is read-only and offline, and its mounts read-only; for an ordinary
 * session neither holds; the claim without the session type, the type without the claim, and an answering run
 * without container isolation are refused before any container is asked for.
 */
import { DEFAULT_RUN_LIMITS } from '@agenthix/core'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { RunContextPayload } from '@agenthix/core'

// assembleRunLaunch (runLaunch.ts) is real in this file — only AgentContainerManager
// is mocked below. Mocked here so these tests never touch the real filesystem,
// and so the mkdir assertions below can see every directory a run asks for.
vi.mock('../credentialFile', () => import('./fakeCredentialFile'))
vi.mock('../homeFolder', () => import('./fakeHomeFolder'))
vi.mock('node:fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    // No workspace here is a Git repository (codeWorkspaceMounts.ts looks for a `.git`).
    lstat: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
    // A run's scratch folder is removed as the run ends (runScratch.ts).
    rm: vi.fn().mockResolvedValue(undefined),
  },
}))

const h = vi.hoisted(() => ({
  resolveAgentContext: vi.fn(),
  verifyHqToken: vi.fn(),
  storeListWorkspacesByOwner: vi.fn(),
  ensureRunning: vi.fn(),
  stopAgent: vi.fn(),
  callHqData: vi.fn(),
  // Captured by the NativeRuntime and AgentPromptBuilder mocks below, so tests
  // can inspect exactly what the engine handed the run and the prompt builder.
  lastRunContext: null as any,
  lastPromptArg: null as any,
  mockPrisma: {
    agentRun: { findUnique: vi.fn(), update: vi.fn() },
    agentSession: { update: vi.fn(), findUnique: vi.fn() },
    transcriptEntry: { count: vi.fn(), create: vi.fn(), createMany: vi.fn() },
    toolCallLog: { findMany: vi.fn() },
  },
}))
vi.mock('#db', () => ({ prisma: h.mockPrisma }))

vi.mock('../agentUtils', async () => {
  const actual = await vi.importActual<any>('../agentUtils')
  return { ...actual, resolveAgentContext: h.resolveAgentContext }
})

vi.mock('../../../server/storage/workspaceRows', () => ({
  listWorkspacesByOwner: h.storeListWorkspacesByOwner,
}))

vi.mock('../../../server/hq/dataClient', () => ({
  callHqData: h.callHqData,
}))

vi.mock('../AgentContainerManager', () => ({
  agentContainerManager: {
    ensureRunning: h.ensureRunning,
    stopAgent: h.stopAgent,
    markRunStart: vi.fn(),
    markRunEnd: vi.fn(),
  },
}))

vi.mock('../../agentDiskPaths', () => ({
  getSiteRoot: vi.fn(() => '/site'),
  AGENT_CONTAINER_CLAUDE_HOME: '/home/appuser/.claude',
}))

vi.mock('../../AgentPromptBuilder', () => ({
  AgentPromptBuilder: vi.fn().mockImplementation(function () { return ({
    buildChatPrompt: vi.fn((arg: any) => { h.lastPromptArg = arg; return Promise.resolve({ systemPrompt: 'system prompt' }) }),
    buildTaskPrompt: vi.fn((arg: any) => { h.lastPromptArg = arg; return Promise.resolve({ systemPrompt: 'system prompt' }) }),
  }) }),
}))

// Spread the real module so exports added later (Task 12's runPackageColumns) stay real.
vi.mock('../../../packages/runPackages', async () => ({
  ...(await vi.importActual<typeof import('../../../packages/runPackages')>('../../../packages/runPackages')),
  resolveRunPackageDirs: vi.fn(async (refs: unknown) => ({ refs, agentDir: '/cache/agent', orgDir: null, platformDir: '/cache/platform' })),
}))
vi.mock('../../promptContent', () => ({ loadPromptContent: vi.fn(async () => ({ instructions: null, org: null })) }))

vi.mock('../../../server/identity/runnerClaim', async (importOriginal) =>
  (await import('./runnerClaimMock')).withDerivedRunner(await importOriginal()))
vi.mock('../../../server/identity/verifyHqToken', () => ({
  verifyHqToken: h.verifyHqToken,
}))

vi.mock('../../../server/siteConfig', () => ({
  getAgentFacingSiteUrl: vi.fn(() => 'http://localhost:4201'),
}))

vi.mock('../SiteStreamEmitter', () => ({
  siteStream: { stream: vi.fn(), status: vi.fn() },
}))

vi.mock('../selectRuntime', () => ({
  selectRuntime: vi.fn().mockImplementation(function () { return ({
    async sessionExists() { return true },
    async *run(context: any) {
      h.lastRunContext = context
      yield { type: 'status', status: 'completed' }
    },
  }) }),
}))
vi.mock('../ClaudeSDKRuntime', () => ({
  ClaudeSDKRuntime: vi.fn().mockImplementation(function () { return ({
    async sessionExists() { return true },
    async *run(_context: any) {
      yield { type: 'status', status: 'completed' }
    },
  }) }),
}))

// resolvePrimaryLocation is mocked per-test below via a settable ref, since
// each test needs a different primary location shape.
const primaryLocRef: { current: any } = { current: null }
vi.mock('../../../server/storage/primaryLocationService', () => ({
  resolvePrimaryLocation: vi.fn(() => primaryLocRef.current),
  getLocationCwd: vi.fn().mockResolvedValue('/tmp/agenthix-test-cwd'),
}))

import { agentEngine } from '../AgentEngine'

function mockAgentRun(overrides: Record<string, unknown> = {}) {
  h.mockPrisma.agentRun.findUnique.mockResolvedValue({
    id: 'run-1', status: 'PENDING', sessionId: 'sess-1', agentId: 'agent-1',
    taskId: null, inputText: 'hi', approvedManifest: { tools: [], bashPatterns: [], approvedAt: 't' },
    ...overrides,
  })
  h.mockPrisma.agentRun.update.mockResolvedValue(undefined)
}

// runtime: 'opencode' + AGENT_CONTAINER_ISOLATION=true (set by several describe blocks'
// beforeEach below) is a test seam, not a supported production pairing — container
// isolation is exercised here purely to drive AgentEngine's container-prep and mount
// logic without pulling in ClaudeSDKRuntime's SDK dependencies.
const AGENT_FIXTURE = {
  id: 'agent-1', handle: 'test-agent', name: 'Test Agent', role: 'worker',
  defaultModel: 'claude-x', runtime: 'opencode', approval: 'bypassed',
  allowedTools: [], allowedBashPatterns: [], isKernel: false,
}
function chatDispatchContext(overrides: Partial<RunContextPayload> = {}): RunContextPayload {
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
function taskDispatchContext(overrides: Partial<RunContextPayload> = {}): RunContextPayload {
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


const ANSWERING = { conversationId: 'c1', projectId: 'pay' }
const ANSWER_SESSION = {
  id: 'sess-1', userId: 'mia', model: null, primaryOwnerType: 'project', primaryOwnerId: 'pay', primaryWorkspaceId: null,
  taskId: null, sessionType: 'answer',
}
const ORDINARY_SESSION = { ...ANSWER_SESSION, sessionType: 'task', taskId: 't1' }
// A bypassed agent: every tool would be offered, so its ordinary container is read-write.
const CLAIMS = {
  sessionId: 'sess-1', agentId: 'agent-1', projectId: 'pay', taskId: null, siteId: 'site-1', userId: 'mia', workspaceId: null, role: null,
  runner: { kind: 'project', projectId: 'pay' },
  permissions: { bypassed: true, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
  exp: Math.floor(Date.now() / 1000) + 900,
}

async function launch(session: Record<string, unknown>, claims: Record<string, unknown>) {
  primaryLocRef.current = { ownerType: 'project', ownerId: 'pay', workspaceId: null, taskId: session.taskId ?? null }
  h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session })
  h.mockPrisma.agentSession.findUnique.mockResolvedValue(session)
  h.verifyHqToken.mockResolvedValue(claims)
  mockAgentRun({ taskId: session.taskId ?? null })
  const context = session.taskId ? taskDispatchContext({ task: { ...taskDispatchContext().task!, projectId: 'pay' }, mounts: { ownerSlugs: { pay: 'pay' } } }) : chatDispatchContext({ mounts: { ownerSlugs: { pay: 'pay' } } })
  await agentEngine.run('run-1', { dispatchContext: context, capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })
}

const failedWith = (pattern: RegExp) => expect(h.mockPrisma.agentRun.update).toHaveBeenCalledWith(
  expect.objectContaining({ where: { id: 'run-1' }, data: expect.objectContaining({ status: 'FAILED', error: expect.stringMatching(pattern) }) }),
)

describe('an answering run’s launch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.AGENT_CONTAINER_ISOLATION = 'true'
    h.mockPrisma.toolCallLog.findMany.mockResolvedValue([])
    h.storeListWorkspacesByOwner.mockResolvedValue([])
    h.ensureRunning.mockResolvedValue('agenthix-test-agent')
    h.stopAgent.mockResolvedValue({ allRemoved: true })
    h.callHqData.mockResolvedValue(undefined)
  })

  it('hands the container manager a read-only, offline key and read-only mounts, for an agent that may write', async () => {
    await launch(ANSWER_SESSION, { ...CLAIMS, answering: ANSWERING })
    expect(h.ensureRunning).toHaveBeenCalledTimes(1)
    const [key, , mounts] = h.ensureRunning.mock.calls[0]
    expect(key).toMatchObject({ ownerType: 'project', ownerId: 'pay', mode: 'ro', offline: true, runner: { kind: 'project', projectId: 'pay' } })
    expect(mounts.locationMode).toBe('ro')
    expect(h.lastRunContext.answering).toEqual(ANSWERING)
  })

  it('an ordinary run of the same project and agent is neither read-only nor offline', async () => {
    await launch(ORDINARY_SESSION, CLAIMS)
    const [key] = h.ensureRunning.mock.calls[0]
    expect(key.mode).toBe('rw')
    expect(key.offline).toBeUndefined()
    expect(h.lastRunContext.answering).toBeUndefined()
  })

  it('refuses the answering claim on a session that is not an answering one, before any container is asked for', async () => {
    await launch(ORDINARY_SESSION, { ...CLAIMS, answering: ANSWERING })
    expect(h.ensureRunning).not.toHaveBeenCalled()
    failedWith(/not an answering one/)
  })

  it('refuses an answering session without the claim, before any container is asked for', async () => {
    await launch(ANSWER_SESSION, CLAIMS)
    expect(h.ensureRunning).not.toHaveBeenCalled()
    failedWith(/only with the answering claim/)
  })

  it('refuses an answering run with container isolation off, before anything starts', async () => {
    process.env.AGENT_CONTAINER_ISOLATION = 'false'
    await launch(ANSWER_SESSION, { ...CLAIMS, answering: ANSWERING })
    expect(h.ensureRunning).not.toHaveBeenCalled()
    failedWith(/container isolation/)
  })
})
