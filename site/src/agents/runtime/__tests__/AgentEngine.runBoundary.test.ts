/**
 * A run reaches its own storage boundary and nothing else, and nothing about a
 * person is mounted. The scaffold is AgentEngine.workspaceMounts.test.ts's,
 * shared through agentEngineMountsHarness.ts.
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

import fs from 'node:fs/promises'
import { getLocationCwd } from '../../../server/storage/primaryLocationService'
import { agentEngine } from '../AgentEngine'
import {
  AGENT_FIXTURE, CHAT_NO_WORKSPACE_SESSION_FIXTURE, chatDispatchContext, mockAgentRun, resetMountMocks,
} from './agentEngineMountsHarness'

const mockFs = vi.mocked(fs)

describe('AgentEngine — container mounts fail closed on the store @SC-322', () => {
  beforeEach(resetMountMocks)

  // Phase 6: the agent's own working directory is gone. A run reaches its storage
  // boundary and nothing else, and carries no path of the agent's own.
  describe('a run reaches its boundary and nothing else', () => {
    // The run's boundary directory is what the native runtime's file tools work
    // in. It is the server's view of the location, never the container-side cwd.
    it('RunContext.workingTreeDir is the location the run works in, not the container path', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      expect(h.lastRunContext.workingTreeDir).toBe(await getLocationCwd(primaryLocRef.current))
      expect(h.lastRunContext.workingTreeDir).not.toBe(h.lastRunContext.cwd)
      expect(h.lastRunContext.workingTreeDir).not.toContain('/agents/')
    })

    it('gives a run a cwd inside its own boundary and no workspace of its own', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      // Where it works is a path inside the boundary's own mount set, and the
      // server-side view of it is that boundary's directory.
      const mounts = h.ensureRunning.mock.calls[0][2]
      expect(mounts.folders.map((l: any) => l.containerDir)).toContain(h.lastRunContext.cwd)
      expect(h.lastRunContext.workingTreeDir).toBe(await getLocationCwd(primaryLocRef.current))

      // And the run carries no directory of the agent's own, in either view.
      expect(h.lastRunContext.agent).not.toHaveProperty('workspaceDir')
      expect(h.lastRunContext.agent).not.toHaveProperty('workspaceServerDir')
      // The engine creates nothing on disk for this run but its scratch folder
      // (runScratch.ts, outside every place) — its pre-run mkdir of the agent's
      // own directory was the only other thing it ever made here.
      for (const [target] of mockFs.mkdir.mock.calls) expect(String(target)).toMatch(/\/run-scratch\//)
      // ensureRunning is handed the boundary, the run's context and the mount
      // set, and nothing else: the two workspace arguments are gone.
      expect(h.ensureRunning.mock.calls[0]).toHaveLength(3)
    })

    it('no container-mode mount destination or prompt line contains the site root', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      // getSiteRoot() is mocked to '/site' in this file — assert it appears nowhere
      // the containerized run or its prompt would see a path.
      const containerDirs = (h.lastPromptArg.containerMounts?.locations ?? []).map((l: any) => l.containerDir)
      for (const dir of containerDirs) expect(dir).not.toContain('/site')
      expect(h.lastPromptArg.containerMounts?.primaryContainerPath).not.toContain('/site')
    })
  })

  // ADR-0058: the per-person mount is gone. hq holds what an agent knows about
  // a person and sends it in the run's context; nothing is bound into the
  // container for it, on any kind of run.
  describe('memory is never mounted', () => {
    it('a personal chat run computes no memory mount at all', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      const mounts = h.ensureRunning.mock.calls[0][2]
      expect(mounts).not.toHaveProperty('memory')
      // Narrower than a bare '/users/' substring: a personal chat run legitimately
      // mounts the invoker's own files location at a host path that also contains
      // '/users/<id>/files' (locationResolver.ts's 'personal' convention) — this
      // checks for the deleted per-agent partition's own shape specifically.
      expect(JSON.stringify(mounts)).not.toContain(`/agents/${AGENT_FIXTURE.handle}/users/`)
      expect(h.lastPromptArg.containerMounts).not.toHaveProperty('hasMemory')
    })

    it('a chat turn inside a task session still labels its invoker — that predicate is untouched', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({
        agent: AGENT_FIXTURE,
        session: { ...CHAT_NO_WORKSPACE_SESSION_FIXTURE, taskId: 't1' },
      })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      expect(h.ensureRunning.mock.calls[0][2]).not.toHaveProperty('memory')
      expect(h.ensureRunning.mock.calls[0][1]).toEqual(expect.objectContaining({ invokerUserId: 'u1' }))
    })

    it('the prompt is handed no memory: memory is recalled through HQ, not sent with the run', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })
      expect(h.lastPromptArg).not.toHaveProperty('memory')
    })
  })
})
