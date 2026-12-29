/**
 * AgentEngine hands ensureRunning a container key per storage boundary and
 * runner (@SC-325). The scaffold is AgentEngine.workspaceMounts.test.ts's,
 * shared through agentEngineMountsHarness.ts.
 */
import { CLUSTER_ENV, DEFAULT_RUN_LIMITS } from '@agenthix/core'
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
import { setHereForTests, type Here } from '../../cluster/here'
import {
  AGENT_FIXTURE, CHAT_NO_WORKSPACE_SESSION_FIXTURE, DEFAULT_CLAIMS, TASK_SESSION_FIXTURE,
  chatDispatchContext, mockAgentRun, resetMountMocks, taskDispatchContext,
} from './agentEngineMountsHarness'

describe('AgentEngine — container mounts fail closed on the store @SC-322', () => {
  beforeEach(resetMountMocks)

  describe('boundary-keyed container wiring @SC-325', () => {
    it('ensureRunning is keyed by the storage location and the mode, and a task session yields invokerUserId: null', async () => {
      primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', taskId: 't1' }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: TASK_SESSION_FIXTURE })
      h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws1', name: 'web' }])
      mockAgentRun({ taskId: 't1' })

      // The session row the launch reads, so the runner on the key is the one
      // the real check derives from it — the project, for a task.
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(TASK_SESSION_FIXTURE)

      await agentEngine.run('run-1', { dispatchContext: taskDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      expect(h.ensureRunning).toHaveBeenCalledWith(
        { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'project', projectId: 'p1' } },
        expect.objectContaining({
          handle: AGENT_FIXTURE.handle,
          sessionId: TASK_SESSION_FIXTURE.id,
          invokerUserId: null,
          taskId: 't1',
        }),
        expect.anything(),
      )
    })

    it('a chat session passes invokerUserId = session.userId, and keys on that person\'s own storage', async () => {
      primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(CHAT_NO_WORKSPACE_SESSION_FIXTURE)
      mockAgentRun({ taskId: null })

      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      expect(h.ensureRunning).toHaveBeenCalledWith(
        { scope: 'storage', ownerType: 'user', ownerId: 'u1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } },
        expect.objectContaining({
          handle: AGENT_FIXTURE.handle,
          sessionId: CHAT_NO_WORKSPACE_SESSION_FIXTURE.id,
          invokerUserId: CHAT_NO_WORKSPACE_SESSION_FIXTURE.userId,
        }),
        expect.anything(),
      )
    })

    it('a run in a cluster is recorded with the machine it worked on', async () => {
      vi.stubEnv(CLUSTER_ENV.machine, 'machine-1')
      setHereForTests({ api: { call: async () => ({ spec: { nodeName: 'machine-2' } }) }, site: { machine: 'machine-1' } } as unknown as Here)
      try {
        primaryLocRef.current = { ownerType: 'user', ownerId: 'u1', workspaceId: null, taskId: null }
        h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: CHAT_NO_WORKSPACE_SESSION_FIXTURE })
        h.mockPrisma.agentSession.findUnique.mockResolvedValue(CHAT_NO_WORKSPACE_SESSION_FIXTURE)
        mockAgentRun({ taskId: null })
        await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })
        expect(h.mockPrisma.agentRun.update).toHaveBeenCalledWith({ where: { id: 'run-1' }, data: { machine: 'machine-2', awayFromHome: true } })
      } finally {
        setHereForTests(undefined)
        vi.unstubAllEnvs()
      }
    })

    it('a chat turn and a task run in one project mount the same set, in different containers (ADR-0074)', async () => {
      // Two real runs of different kinds, each resolving its own mounts through
      // the real containerPrep, compared on what they hand the container
      // manager. The boundary and the mount set are the owner's, so they are
      // equal; the runner is not — the chat runs for the person, the task for
      // the project — so they are two containers with two harness homes.
      h.storeListWorkspacesByOwner.mockResolvedValue([{ id: 'ws1', name: 'web' }])
      const ownerSlugs = { mounts: { ownerSlugs: { p1: 'web' } } }
      const chatInProject = { ...CHAT_NO_WORKSPACE_SESSION_FIXTURE, primaryOwnerType: 'project', primaryOwnerId: 'p1' }

      primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: chatInProject })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(chatInProject)
      mockAgentRun({ taskId: null })
      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext(ownerSlugs), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', taskId: 't1' }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: TASK_SESSION_FIXTURE })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(TASK_SESSION_FIXTURE)
      mockAgentRun({ id: 'run-2', taskId: 't1' })
      await agentEngine.run('run-2', { dispatchContext: taskDispatchContext(), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      const [chatKey, chatCtx, chatMounts] = h.ensureRunning.mock.calls[0]
      const [taskKey, taskCtx, taskMounts] = h.ensureRunning.mock.calls[1]
      expect(chatKey).toEqual({ scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } })
      expect(taskKey).toEqual({ ...chatKey, runner: { kind: 'project', projectId: 'p1' } })
      expect(taskMounts).toEqual(chatMounts)
      // The tasks root is in the set for BOTH — it is the owner's, not the run's.
      expect(chatMounts.folders.map((l: any) => l.containerDir)).toContain('/projects/p1/tasks')
      // …and these really were two different run shapes, not the same one twice.
      expect(chatCtx.taskId).toBeNull()
      expect(taskCtx.taskId).toBe('t1')
      // Only the cwd differs, and it is a path inside the shared set.
      expect(h.lastPromptArg.containerMounts.primaryContainerPath).toBe('/projects/p1/tasks/t1')
    })

    it('two sessions of one person in one boundary hand ensureRunning the same key', async () => {
      const first = { ...CHAT_NO_WORKSPACE_SESSION_FIXTURE, primaryOwnerType: 'project', primaryOwnerId: 'p1' }
      const second = { ...first, id: 'sess-2' }
      primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }
      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: first })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(first)
      mockAgentRun({ taskId: null })
      await agentEngine.run('run-1', { dispatchContext: chatDispatchContext({ mounts: { ownerSlugs: { p1: 'web' } } }), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: second })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(second)
      mockAgentRun({ id: 'run-2', sessionId: 'sess-2', taskId: null })
      await agentEngine.run('run-2', { dispatchContext: chatDispatchContext({ mounts: { ownerSlugs: { p1: 'web' } } }), capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      expect(h.ensureRunning.mock.calls[0][0]).toEqual({
        scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' },
      })
      expect(h.ensureRunning.mock.calls[0][0]).toEqual(h.ensureRunning.mock.calls[1][0])
      expect(h.ensureRunning.mock.calls[0][1].sessionId).not.toBe(h.ensureRunning.mock.calls[1][1].sessionId)
    })

    it('two members chatting in one project get two keys, one per person, over the same mount set', async () => {
      const alice = { ...CHAT_NO_WORKSPACE_SESSION_FIXTURE, userId: 'u-alice', primaryOwnerType: 'project', primaryOwnerId: 'p1' }
      const bob = { ...alice, id: 'sess-2', userId: 'u-bob' }
      primaryLocRef.current = { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }
      const dispatch = chatDispatchContext({ mounts: { ownerSlugs: { p1: 'web' } } })

      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: alice })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(alice)
      h.verifyHqToken.mockResolvedValue({ ...DEFAULT_CLAIMS, userId: 'u-alice' })
      mockAgentRun({ taskId: null })
      await agentEngine.run('run-1', { dispatchContext: dispatch, capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: bob })
      h.mockPrisma.agentSession.findUnique.mockResolvedValue(bob)
      h.verifyHqToken.mockResolvedValue({ ...DEFAULT_CLAIMS, sessionId: 'sess-2', userId: 'u-bob' })
      mockAgentRun({ id: 'run-2', sessionId: 'sess-2', taskId: null })
      await agentEngine.run('run-2', { dispatchContext: dispatch, capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

      const [aliceKey, , aliceMounts] = h.ensureRunning.mock.calls[0]
      const [bobKey, , bobMounts] = h.ensureRunning.mock.calls[1]
      expect(aliceKey.runner).toEqual({ kind: 'person', userId: 'u-alice' })
      expect(bobKey.runner).toEqual({ kind: 'person', userId: 'u-bob' })
      expect(bobMounts).toEqual(aliceMounts)
    })
  })
})
