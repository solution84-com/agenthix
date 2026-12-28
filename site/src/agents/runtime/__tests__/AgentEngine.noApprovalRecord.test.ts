/**
 * A run whose row holds no record of what it was approved to do, or one that cannot be read, is refused at launch:
 * the row is never marked RUNNING, and no container or runtime is started for it.
 */
import { DEFAULT_RUN_LIMITS, type RunContextPayload } from '@agenthix/core'
import { describe, it, expect, beforeEach, vi } from 'vitest'

const { h, ...m } = await vi.hoisted(() => import('./agentEngineMountsHarness'))
const started = vi.hoisted(() => ({ prepareAgentContainer: vi.fn(), selectRuntime: vi.fn(), registerRunScratch: vi.fn(), status: vi.fn() }))

vi.mock('#db', () => ({ prisma: h.mockPrisma }))
vi.mock('../agentUtils', async () => ({
  ...(await vi.importActual<typeof import('../agentUtils')>('../agentUtils')),
  resolveAgentContext: h.resolveAgentContext,
}))
vi.mock('../../../server/storage/primaryLocationService', () => ({
  resolvePrimaryLocation: vi.fn(() => ({ ownerType: 'user', ownerId: 'u1' })),
  getLocationCwd: vi.fn(async () => '/tmp/agenthix-test-cwd'),
}))
vi.mock('../../agentDiskPaths', () => ({ getSiteRoot: vi.fn(() => '/site'), AGENT_CONTAINER_CLAUDE_HOME: '/home/appuser/.claude' }))
vi.mock('../containerPrep', async () => ({
  ...(await vi.importActual<typeof import('../containerPrep')>('../containerPrep')),
  prepareAgentContainer: started.prepareAgentContainer,
}))
vi.mock('../../AgentPromptBuilder', () => ({
  AgentPromptBuilder: vi.fn().mockImplementation(function () { return { buildChatPrompt: vi.fn(async () => ({ systemPrompt: 'p' })) } }),
}))
vi.mock('../../../server/identity/runnerClaim', async (importOriginal) =>
  (await import('./runnerClaimMock')).withDerivedRunner(await importOriginal()))
vi.mock('../../../server/identity/verifyHqToken', () => ({ verifyHqToken: h.verifyHqToken }))
vi.mock('../../../server/siteConfig', () => ({ getAgentFacingSiteUrl: vi.fn(() => null) }))
vi.mock('../../../server/artefacts/runScratch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../server/artefacts/runScratch')>()),
  registerRunScratch: started.registerRunScratch,
}))
vi.mock('../SiteStreamEmitter', () => ({ siteStream: { stream: vi.fn(), status: started.status } }))
vi.mock('../selectRuntime', () => ({ selectRuntime: started.selectRuntime }))
vi.mock('../../../packages/runPackages', () => ({
  resolveRunPackageDirs: vi.fn(async (refs: unknown) => ({ refs, agentDir: '/cache/agent', orgDir: null, platformDir: '/cache/platform' })),
}))
vi.mock('../../promptContent', () => ({ loadPromptContent: vi.fn(async () => ({ instructions: null, org: null })) }))
vi.mock('../../../packages/boundaryOverrides', () => ({ resolveBoundaryOverrideDir: vi.fn(async () => null) }))

import { agentEngine } from '../AgentEngine'
import { NO_APPROVAL_RECORD } from '../runLaunch'

const run = (context: RunContextPayload = m.chatDispatchContext()) =>
  agentEngine.run('run-1', { queued: false, capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS, dispatchContext: context, chatContext: { sessionContext: null } })

const statusesWritten = () => h.mockPrisma.agentRun.update.mock.calls.map(([arg]) => arg.data.status)

describe('a run with no record of what it was approved to do', () => {
  beforeEach(() => {
    m.resetMountMocks()
    h.mockPrisma.transcriptEntry.count.mockResolvedValue(0)
    h.mockPrisma.agentSession.findUnique.mockResolvedValue({ ...m.CHAT_NO_WORKSPACE_SESSION_FIXTURE, title: 'A chat' })
    h.resolveAgentContext.mockResolvedValue({ agent: m.AGENT_FIXTURE, session: m.CHAT_NO_WORKSPACE_SESSION_FIXTURE })
    started.prepareAgentContainer.mockResolvedValue(null)
    started.selectRuntime.mockReturnValue({ sessionExists: async () => true, async *run() { yield { type: 'status', status: 'completed' } } })
  })

  const expectRefused = async () => {
    expect(await run()).toEqual({ status: 'FAILED' })
    expect(statusesWritten()).toEqual(['FAILED'])
    expect(started.prepareAgentContainer).not.toHaveBeenCalled()
    expect(started.registerRunScratch).not.toHaveBeenCalled()
    expect(started.selectRuntime).not.toHaveBeenCalled()
  }

  it('is refused with nothing started, and says why where its reply would be', async () => {
    m.mockAgentRun({ approvedManifest: null })

    await expectRefused()

    expect(started.status.mock.calls.map(([event]) => event)).toEqual([expect.objectContaining({ status: 'FAILED', error: NO_APPROVAL_RECORD })])
    const written = h.mockPrisma.transcriptEntry.createMany.mock.calls.flatMap(([arg]) => arg.data)
    expect(written).toEqual([expect.objectContaining({ kind: 'RUN_FAILED', detail: { reason: NO_APPROVAL_RECORD } })])
  })

  it.each([
    ['an empty object', {}],
    ['a list', []],
    ['text', 'approved'],
    ['no tools', { bashPatterns: [], approvedAt: 't' }],
    ['tools that are not names', { tools: [{ name: 'bash' }], bashPatterns: [], approvedAt: 't' }],
    ['commands that are not a list', { tools: [], bashPatterns: '*', approvedAt: 't' }],
    ['no time of approval', { tools: [], bashPatterns: [] }],
  ])('is refused the same way when the record is malformed: %s', async (_label, approvedManifest) => {
    m.mockAgentRun({ approvedManifest })
    await expectRefused()
  })

  it('starts when its record is whole, with nothing approved in it', async () => {
    m.mockAgentRun({ approvedManifest: { tools: [], bashPatterns: [], approvedAt: 't' } })
    expect(await run()).not.toEqual({ status: 'FAILED' })
    expect(statusesWritten()[0]).toBe('RUNNING')
    expect(started.selectRuntime).toHaveBeenCalled()
  })

  it('is left alone when it is no longer waiting to start', async () => {
    m.mockAgentRun({ status: 'CANCELLED', approvedManifest: null })
    expect(await run()).toBeUndefined()
    expect(statusesWritten()).toEqual([])
  })
})
