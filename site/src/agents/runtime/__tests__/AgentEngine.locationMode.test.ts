/**
 * A run's location mode follows its verified capability (@SC-334, @SC-335).
 * The scaffold is AgentEngine.workspaceMounts.test.ts's, shared through
 * agentEngineMountsHarness.ts.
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
  AGENT_FIXTURE, CHAT_NO_WORKSPACE_SESSION_FIXTURE, DEFAULT_CLAIMS, chatDispatchContext, mockAgentRun, resetMountMocks,
} from './agentEngineMountsHarness'

describe('AgentEngine — container mounts fail closed on the store @SC-322', () => {
  beforeEach(resetMountMocks)

  // Phase 5d-1 (spec §6.4): AgentMounts.locationMode is decided from the
  // VERIFIED capability's permissions — extracted before prepareAgentContainer is
  // called (moved up in AgentEngine.processRun) so the mount decision and the
  // RunContext's own allowedTools/neverTools always agree, never independently
  // re-derived.
  describe('locationMode wiring @SC-334 @SC-335', () => {
    it('a capability whose effective set has no write tools yields locationMode ro', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      h.verifyHqToken.mockResolvedValue({
        ...DEFAULT_CLAIMS,
        permissions: {
          bypassed: false,
          allowedTools: [{ name: 'read_file', state: 'always' }],
          allowedBashPatterns: [],
          neverTools: [],
        },
      })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      const mounts = h.ensureRunning.mock.calls[0][2]
      expect(mounts.locationMode).toBe('ro')
    })

    it('a write-capable capability yields locationMode rw', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      h.verifyHqToken.mockResolvedValue({
        ...DEFAULT_CLAIMS,
        permissions: {
          bypassed: false,
          allowedTools: [{ name: 'write_file', state: 'always' }],
          allowedBashPatterns: [],
          neverTools: [],
        },
      })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      const mounts = h.ensureRunning.mock.calls[0][2]
      expect(mounts.locationMode).toBe('rw')
    })
  })
})
