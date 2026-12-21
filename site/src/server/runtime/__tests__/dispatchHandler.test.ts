/**
 * Dispatch handler unit tests (plan 5d-2 task 8, @SC-337) — the run.dispatch
 * ack and the deferred-manifest continuation. Real chatExecution.ts
 * runs underneath (not mocked) so these tests prove the genuine run-row +
 * dispatch-blob behaviour, not a stand-in for it; only prisma, the engine and
 * the stream emitter are mocked. The other control methods are in
 * dispatchHandler.runControl.test.ts and dispatchHandler.agentMethods.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const {
  mockAgentRunCreate, mockAgentRunFindFirst, mockAgentRunFindUnique, mockAgentRunUpdate,
  mockAgentSessionUpsert, mockTranscriptEntryCreate,
  mockEngineRun, mockEngineCancelRun, mockEngineSteerRun,
  mockStopAgent, mockSiteStreamStatus, mockSiteStreamStream,
  mockBuildChatSections, mockBuildTaskSections,
} = await vi.hoisted(() => import('./dispatchHandlerHarness'))

vi.mock('#db', () => ({
  prisma: {
    agentRun: { create: mockAgentRunCreate, findFirst: mockAgentRunFindFirst, findUnique: mockAgentRunFindUnique, update: mockAgentRunUpdate, updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    agentSession: { upsert: mockAgentSessionUpsert, findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
    transcriptEntry: { create: mockTranscriptEntryCreate },
  },
}))

vi.mock('../../../agents/runtime/AgentEngine', () => ({
  agentEngine: { run: mockEngineRun, cancelRun: mockEngineCancelRun, steerRun: mockEngineSteerRun },
}))

vi.mock('../../../agents/runtime/AgentContainerManager', () => ({
  agentContainerManager: { stopAgent: mockStopAgent },
}))

vi.mock('../../../agents/runtime/SiteStreamEmitter', () => ({
  siteStream: { status: mockSiteStreamStatus, stream: mockSiteStreamStream },
}))

vi.mock('../../../agents/AgentPromptBuilder', () => ({
  AgentPromptBuilder: vi.fn().mockImplementation(function () { return ({
    buildChatSections: mockBuildChatSections,
    buildTaskSections: mockBuildTaskSections,
  }) }),
}))

// Spread the real module so exports added later (Task 12's runPackageColumns) stay real.
vi.mock('../../../packages/runPackages', async () => ({
  ...(await vi.importActual<typeof import('../../../packages/runPackages')>('../../../packages/runPackages')),
  resolveRunPackageDirs: vi.fn(async (refs: unknown) => ({ refs, agentDir: '/cache/agent', orgDir: null, platformDir: '/cache/platform' })),
}))
vi.mock('../../../agents/promptContent', () => ({ loadPromptContent: vi.fn(async () => ({ instructions: null, org: null })) }))

import { handleRunDispatch } from '../dispatchHandler'
import { AGENT_CONFIG, CONTEXT, CHAT_DISPATCH_PARAMS, resetDispatchMocks } from './dispatchHandlerHarness'

beforeEach(resetDispatchMocks)

describe('run.dispatch @SC-337', () => {
  it('acks with {runId, sessionId} synchronously while the engine promise is still pending', async () => {
    // A flag, not just "the resolver exists" (spec review): engineResolved
    // must still read false at the moment the ack is asserted, proving the
    // ack genuinely didn't wait on the engine — a defined-but-unresolved
    // Promise proves nothing about ordering on its own.
    let engineResolved = false
    let resolveEngine: (() => void) | undefined
    mockEngineRun.mockReturnValue(new Promise<void>(resolve => {
      resolveEngine = () => { engineResolved = true; resolve() }
    }))

    const result = await handleRunDispatch(CHAT_DISPATCH_PARAMS)

    expect(result).toEqual({ runId: 'run-1', sessionId: 'sess-1' })
    expect(engineResolved).toBe(false)

    resolveEngine!()
    await new Promise(resolve => setImmediate(resolve))
    expect(engineResolved).toBe(true)
  })

  it('upserts the session idempotently via the same seed-upsert path every call', async () => {
    mockEngineRun.mockReturnValue(new Promise<void>(() => {}))

    await handleRunDispatch(CHAT_DISPATCH_PARAMS)
    await handleRunDispatch(CHAT_DISPATCH_PARAMS)

    expect(mockAgentSessionUpsert).toHaveBeenCalledTimes(2)
    for (const call of mockAgentSessionUpsert.mock.calls) {
      expect(call[0]).toMatchObject({ where: { id: 'sess-1' }, update: {} })
    }
  })

  it('refuses an unknown kind before any run is created', async () => {
    await expect(
      handleRunDispatch({ ...CHAT_DISPATCH_PARAMS, kind: 'bogus' }),
    ).rejects.toThrow(/run\.dispatch/)
    expect(mockAgentRunCreate).not.toHaveBeenCalled()
  })

  // hq dispatches a run it found no model for, so the run fails with the reason
  // and the session is still seeded (runModel.ts, runLaunch.ts).
  it('takes a run with no model when hq says why it has none', async () => {
    mockEngineRun.mockReturnValue(new Promise<void>(() => {}))
    const problem = 'No model provider is working.'

    const result = await handleRunDispatch({
      ...CHAT_DISPATCH_PARAMS,
      model: '',
      context: { ...CONTEXT, credentialProblem: problem },
    })

    expect(result).toEqual({ runId: 'run-1', sessionId: 'sess-1' })
    expect(mockAgentSessionUpsert).toHaveBeenCalledTimes(1)
    expect(mockEngineRun.mock.calls[0][1].dispatchContext.credentialProblem).toBe(problem)
  })

  it('refuses a run with no model and no reason for it', async () => {
    await expect(handleRunDispatch({ ...CHAT_DISPATCH_PARAMS, model: '' })).rejects.toThrow(/credentialProblem/)
    expect(mockAgentRunCreate).not.toHaveBeenCalled()
  })

  // hq's own ChatRunner (dispatchService.ts's buildContext) never dispatches
  // a chat run without context.chat — reaching this state means something is
  // already wrong, so a chat dispatch missing it is refused at the boundary
  // rather than silently degrading to a context-free prompt (spec review).
  it('refuses a chat dispatch whose context carries no context.chat', async () => {
    const { chat: _omitted, ...contextWithoutChat } = CONTEXT
    await expect(
      handleRunDispatch({ ...CHAT_DISPATCH_PARAMS, context: contextWithoutChat }),
    ).rejects.toThrow(/context\.chat/)
    expect(mockAgentRunCreate).not.toHaveBeenCalled()
  })

  // No secret at rest (spec review, HIGH): the dispatch blob persisted onto
  // AgentRun.metadata is {kind, startedBy, runLimits} ONLY — never context (which carries
  // credential, the run's own model credential) or capabilityJwt. Smuggling-style
  // assertion on the exact key set, same technique the session-patch pick
  // test uses — a widened blob type must fail here at the FIRST future edit
  // that adds a field back in, not silently reintroduce the exposure.
  it('persists ONLY {kind, startedBy, runLimits} onto the run row metadata.dispatch — never context or capabilityJwt', async () => {
    mockEngineRun.mockReturnValue(new Promise<void>(() => {}))

    await handleRunDispatch(CHAT_DISPATCH_PARAMS)

    expect(mockAgentRunCreate).toHaveBeenCalledTimes(1)
    const data = mockAgentRunCreate.mock.calls[0][0].data
    expect(Object.keys(data.metadata.dispatch).sort()).toEqual(['kind', 'runLimits', 'startedBy'])
    expect(data.metadata.dispatch).toEqual({ kind: 'chat', startedBy: 'person', runLimits: { timeLimitMinutes: 60, turnLimit: 100 } })
  })
})

// Integration-level proof that the deferred-manifest second frame must
// carry the run's TRUE terminal status,
// not an assumed COMPLETED — end to end through handleRunDispatch, not just
// reportDeferredManifestIfAny's own unit tests.
describe('deferred-manifest continuation carries the engine\'s true outcome', () => {
  // Deferred mode requires approval that is not bypassed; the mock engine
  // simulates PreToolUse populating the collector before resolving, since a
  // bare mock can't run real tool-gating logic itself.
  const DEFERRED_AGENT = { ...AGENT_CONFIG, approval: 'immediate' }
  const DEFERRED_PARAMS = { ...CHAT_DISPATCH_PARAMS, context: { ...CONTEXT, agent: DEFERRED_AGENT } }

  async function flush() {
    await new Promise(resolve => setImmediate(resolve))
  }

  it('a deferred run whose engine resolves FAILED sends a second status frame carrying FAILED, not COMPLETED', async () => {
    mockAgentRunUpdate.mockResolvedValue({})
    mockEngineRun.mockImplementation(async (_runId: string, options: { deferredManifest?: { tools: unknown[] } }) => {
      options.deferredManifest?.tools.push({ name: 'Bash', reason: 'needs it' })
      return { status: 'FAILED' }
    })

    await handleRunDispatch(DEFERRED_PARAMS)
    await flush()

    expect(mockSiteStreamStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED' }))
  })

  it('the COMPLETED path is unchanged', async () => {
    mockAgentRunUpdate.mockResolvedValue({})
    mockEngineRun.mockImplementation(async (_runId: string, options: { deferredManifest?: { tools: unknown[] } }) => {
      options.deferredManifest?.tools.push({ name: 'Bash', reason: 'needs it' })
      return { status: 'COMPLETED' }
    })

    await handleRunDispatch(DEFERRED_PARAMS)
    await flush()

    expect(mockSiteStreamStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED' }))
  })

  // A failure INSIDE reportDeferredManifestIfAny (the row update, here) must
  // be attributed to the report, not misdiagnosed
  // as the run itself having failed — a real run succeeded; only its approval
  // card was lost.
  it('a failure inside the deferred-manifest report is attributed to the report, not misdiagnosed as the run failing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockAgentRunUpdate.mockRejectedValue(new Error('db unavailable'))
      mockEngineRun.mockImplementation(async (_runId: string, options: { deferredManifest?: { tools: unknown[] } }) => {
        options.deferredManifest?.tools.push({ name: 'Bash', reason: 'needs it' })
        return { status: 'COMPLETED' }
      })

      await handleRunDispatch(DEFERRED_PARAMS)
      await flush()

      const messages = errorSpy.mock.calls.map(call => String(call[0]))
      expect(messages.some(m => m.includes('deferred-manifest report failed') && m.includes('approval card may be lost'))).toBe(true)
      expect(messages.some(m => /run [\w-]+ failed:/.test(m))).toBe(false)
    } finally {
      errorSpy.mockRestore()
    }
  })
})
