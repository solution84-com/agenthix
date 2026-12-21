/**
 * From a phase 5c review: AgentEngine's workspace-store read
 * inside prepareAgentContainer — the owner's workspace listing
 * (listWorkspacesByOwner), which ADR-0057 made the single read behind both the
 * mount set and the primary workspace's slug — must fail closed. A run must
 * never mount a deleted workspace's path (a primary workspace missing from its
 * own owner's listing throws) or start with an incomplete mount set silently
 * missing an unreachable site's workspaces (any store error propagates out of
 * prepareAgentContainer and fails the run).
 *
 * Modeled on AgentEngine.taskScope.test.ts's scaffold — the lightest seam that
 * still runs prepareAgentContainer for real is AgentEngine.run() end to end
 * with AGENT_CONTAINER_ISOLATION enabled.
 *
 * Severed from hq's version (phase 5d-2): the workspace-store reads no
 * longer cross hq's `storage/workspaceStore` channel indirection — they're
 * direct reads against site's own Workspace table (server/storage/workspaceRows.ts),
 * mocked below the same way. Membership queries (ProductMember/ProjectMember)
 * and the primary owner's slug (project/product/program tables) are gone
 * entirely — site has no delegate for any of them (SC-338) — replaced by the
 * dispatch context's pre-resolved `ctx.mounts`. `db` is gone; site's own
 * `prisma` is mocked directly with the four runtime-model delegate names.
 *
 * The rest of the container-mount tests share this file's scaffold
 * (agentEngineMountsHarness.ts): AgentEngine.boundaryKeys, .runBoundary and
 * .locationMode.
 */
import { DEFAULT_RUN_LIMITS } from '@agenthix/core'
import { describe, it, expect, beforeEach, vi } from 'vitest'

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

const { h, primaryLocRef } = await vi.hoisted(() => import('./agentEngineMountsHarness'))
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

vi.mock('../../../server/storage/primaryLocationService', () => ({
  resolvePrimaryLocation: vi.fn(() => primaryLocRef.current),
  getLocationCwd: vi.fn().mockResolvedValue('/tmp/agenthix-test-cwd'),
}))

import { agentEngine } from '../AgentEngine'
import {
  AGENT_FIXTURE, CHAT_NO_WORKSPACE_SESSION_FIXTURE, CHAT_WORKSPACE_SESSION_FIXTURE, DEFAULT_CLAIMS,
  TASK_SESSION_FIXTURE, chatDispatchContext, mockAgentRun, resetMountMocks, taskDispatchContext,
} from './agentEngineMountsHarness'

describe('AgentEngine — container mounts fail closed on the store @SC-322', () => {
  beforeEach(resetMountMocks)

  it('a run whose session row could not be read prepares no container at all', async () => {
    // The real `resolveAgentContext`, not the stub the rest of this file uses:
    // this is the gate itself, driven with the null the engine threads down
    // when it cannot read the row. It sits before `prepareAgentContainer`, so a
    // run that is placed on a key of its own — and therefore describes no
    // boundary — can never reach a boundary's container. TypeScript already
    // holds the ordering (the container needs fields only the non-null session
    // has); this guards a rewrite that reintroduces a read or a default.
    const actual = await vi.importActual<typeof import('../agentUtils')>('../agentUtils')
    h.resolveAgentContext.mockImplementation(actual.resolveAgentContext)
    h.mockPrisma.agentSession.findUnique.mockResolvedValue(null)
    mockAgentRun({ taskId: null })

    await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    expect(h.ensureRunning).not.toHaveBeenCalled()
    expect(h.mockPrisma.agentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'run-1' },
        data: expect.objectContaining({ status: 'FAILED', error: 'Session not found' }),
      }),
    )
  })

  it('a deleted primary workspace (absent from its owner\'s listing) fails the run rather than mounting the raw id', async () => {
    primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: 'ws-missing', taskId: null }
    h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_WORKSPACE_SESSION_FIXTURE })
    h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws-other', name: 'Still here' }])
    mockAgentRun({ taskId: null })

    await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    expect(h.ensureRunning).not.toHaveBeenCalled()
    expect(h.mockPrisma.agentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'run-1' },
        data: expect.objectContaining({ status: 'FAILED', error: expect.stringContaining('no longer exists') }),
      }),
    )
  })

  it('a chat run reads its own owner\'s workspaces too — the set is the owner\'s, not the run\'s', async () => {
    primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
    h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
    h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws9', name: 'Notes' }])
    mockAgentRun({ taskId: null })

    await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    expect(h.storeListWorkspacesByOwner).toHaveBeenCalledWith({ ownerType: 'user', ownerId: 'u1', select: 'names' })
    const mounts = h.ensureRunning.mock.calls[0][2]
    expect(mounts.folders.map((l: any) => l.containerDir)).toContain('/users/u1/workspaces/ws9')
  })

  it("binds the owner's container/ once, so a workspace hq never listed is inside it too (ADR-0079)", async () => {
    primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
    h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
    h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws9', name: 'Notes' }, { id: 'ws-new', name: 'Fresh' }])
    mockAgentRun({ taskId: null })

    await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    const mounts = h.ensureRunning.mock.calls[0][2]
    expect(mounts.boundary).toEqual({ hostDir: '/site/users/u1/container', containerDir: '/users/u1' })
    expect(mounts.folders.map((l: any) => l.containerDir)).toEqual(expect.arrayContaining(['/users/u1/workspaces/ws9', '/users/u1/workspaces/ws-new']))
  })

  it('nothing refuses a run for a "blocked" workspace any more — the capability carries no such claim', async () => {
    primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: 'ws9', taskId: null }
    h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: { ...CHAT_NO_WORKSPACE_SESSION_FIXTURE, primaryWorkspaceId: 'ws9' } })
    h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws9', name: 'Notes' }])
    // What a pre-ADR-0079 hq would have sent; the site no longer reads it.
    h.verifyHqToken.mockResolvedValue({ ...DEFAULT_CLAIMS, workspaceId: 'ws9', workspaceBlocked: true, blockedWorkspaceIds: ['ws9'] })
    mockAgentRun({ taskId: null })

    await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    expect(h.ensureRunning).toHaveBeenCalled()
    expect(h.lastRunContext.cwd).toBe('/users/u1/workspaces/ws9')
    expect(h.mockPrisma.agentRun.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    )
  })

  it('a task run reads listWorkspacesByOwner for the project owner with the "names" select — a site-local read, no siteId needed', async () => {
    primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', taskId: 't1' }
    h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: TASK_SESSION_FIXTURE })
    h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws1', name: 'web' }])
    mockAgentRun({ taskId: 't1' })

    await agentEngine.run('run-1', { dispatchContext: taskDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    expect(h.storeListWorkspacesByOwner).toHaveBeenCalledWith({ ownerType: 'project', ownerId: 'p1', select: 'names' })
    expect(h.ensureRunning).toHaveBeenCalled()
    expect(h.mockPrisma.agentRun.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    )
  })

  it('a store failure listing project workspaces propagates out of prepareAgentContainer and fails the run', async () => {
    primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', taskId: 't1' }
    h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: TASK_SESSION_FIXTURE })
    h.storeListWorkspacesByOwner.mockRejectedValue(new Error('Execution Site "Box One" is unreachable'))
    mockAgentRun({ taskId: 't1' })

    await agentEngine.run('run-1', { dispatchContext: taskDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

    expect(h.ensureRunning).not.toHaveBeenCalled()
    expect(h.mockPrisma.agentRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'run-1' },
        data: expect.objectContaining({ status: 'FAILED', error: expect.stringContaining('unreachable') }),
      }),
    )
  })
})
