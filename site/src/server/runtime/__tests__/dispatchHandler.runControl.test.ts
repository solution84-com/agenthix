/**
 * Dispatch handler unit tests (plan 5d-2 task 8) — the control methods hq sends
 * about a run already dispatched: run.steer, run.cancel, run.reject and
 * run.approve. Real chatExecution.ts runs underneath (not mocked); only prisma,
 * the engine and the stream emitter are mocked.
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

import { handleRunCancel, handleRunSteer, handleRunReject, handleRunApprove } from '../dispatchHandler'
import { resetDispatchMocks } from './dispatchHandlerHarness'

beforeEach(resetDispatchMocks)

describe('run.steer (site protocol 1.4)', () => {
  const steer = { runId: 'run-1', steerId: '11111111-2222-4333-8444-555555555555', text: '  Skip the payment tests ', byUserId: 'user-sam' }
  beforeEach(() => mockEngineSteerRun.mockReset().mockResolvedValue({ delivered: true }))

  it("hands the engine the steer, trimmed, and answers the engine's answer", async () => {
    expect(await handleRunSteer(steer)).toEqual({ delivered: true })
    expect(mockEngineSteerRun).toHaveBeenCalledWith({ ...steer, text: 'Skip the payment tests' })
  })

  it('refuses a steer with no text, too long a text, an id that is not a UUID, or no sender', async () => {
    await expect(handleRunSteer({ ...steer, text: '   ' })).rejects.toThrow(/run\.steer: text/)
    await expect(handleRunSteer({ ...steer, text: 'x'.repeat(32_001) })).rejects.toThrow(/run\.steer: text/)
    await expect(handleRunSteer({ ...steer, steerId: 'not-a-uuid' })).rejects.toThrow(/run\.steer: steerId/)
    await expect(handleRunSteer({ ...steer, byUserId: undefined })).rejects.toThrow(/run\.steer: byUserId/)
    expect(mockEngineSteerRun).not.toHaveBeenCalled()
  })
})

describe('run.cancel @SC-523', () => {
  beforeEach(() => mockEngineCancelRun.mockReset())

  it('forwards no reason on an ordinary Stop', async () => {
    await handleRunCancel({ runId: 'run-1' })

    expect(mockEngineCancelRun).toHaveBeenCalledWith('run-1', undefined, undefined)
  })

  it('forwards the name of the person who stopped it', async () => {
    await handleRunCancel({ runId: 'run-1', by: 'ana' })

    expect(mockEngineCancelRun).toHaveBeenCalledWith('run-1', undefined, 'ana')
  })

  it('refuses an empty name', async () => {
    await expect(handleRunCancel({ runId: 'run-1', by: '' })).rejects.toThrow(/by/)
    expect(mockEngineCancelRun).not.toHaveBeenCalled()
  })

  it('forwards reason: "withdrawn" (a waiting message cancelled)', async () => {
    await handleRunCancel({ runId: 'run-1', reason: 'withdrawn', by: 'ana' })

    expect(mockEngineCancelRun).toHaveBeenCalledWith('run-1', 'withdrawn', 'ana')
  })

  it('forwards reason: "interrupted"', async () => {
    await handleRunCancel({ runId: 'run-1', reason: 'interrupted' })

    expect(mockEngineCancelRun).toHaveBeenCalledWith('run-1', 'interrupted', undefined)
  })

  it('reads an unrecognised reason as an ordinary Stop, and still cancels', async () => {
    await handleRunCancel({ runId: 'run-1', reason: 'bogus' })
    expect(mockEngineCancelRun).toHaveBeenCalledWith('run-1', undefined, undefined)
  })
})

describe('run.reject', () => {
  it('rejects a chat run: manifest REJECTED write with when, no message of the person\'s, CANCELLED status frame', async () => {
    mockAgentRunFindUnique.mockResolvedValue({
      id: 'run-1', taskId: null, sessionId: 'sess-1', agentId: 'agent-1',
      manifestStatus: 'PENDING_APPROVAL',
      metadata: { dispatch: { kind: 'chat' } },
    })
    mockAgentRunUpdate.mockResolvedValue({})
    mockTranscriptEntryCreate.mockResolvedValue({})

    await handleRunReject({ runId: 'run-1', reason: 'too risky' })

    expect(mockAgentRunUpdate).toHaveBeenCalledWith({
      where: { id: 'run-1' },
      data: expect.objectContaining({ status: 'CANCELLED', manifestStatus: 'REJECTED', error: 'too risky', manifestDecidedAt: expect.any(Date) }),
    })
    expect(mockTranscriptEntryCreate).not.toHaveBeenCalled()
    // The stored blob no longer carries agent config (spec review, HIGH) —
    // agentHandle is always the bare agentId now, never a resolved handle.
    expect(mockSiteStreamStatus).toHaveBeenCalledWith(expect.objectContaining({
      runId: 'run-1', status: 'CANCELLED', error: 'too risky', agentHandle: 'agent-1',
    }))
  })

  it('records who denied it, when hq names them', async () => {
    mockAgentRunFindUnique.mockResolvedValue({
      id: 'run-3', taskId: null, sessionId: 'sess-3', agentId: 'agent-1', manifestStatus: 'PENDING_APPROVAL', metadata: null,
    })
    mockAgentRunUpdate.mockResolvedValue({})

    await handleRunReject({ runId: 'run-3', reason: 'no', decidedBy: 'user-9' })

    expect(mockAgentRunUpdate).toHaveBeenCalledWith({
      where: { id: 'run-3' },
      data: expect.objectContaining({ manifestStatus: 'REJECTED', manifestDecidedById: 'user-9' }),
    })
  })

  it('a task run gets no transcript entry (that data is hq-owned)', async () => {
    mockAgentRunFindUnique.mockResolvedValue({
      id: 'run-2', taskId: 'task-1', sessionId: 'sess-2', agentId: 'agent-1',
      manifestStatus: 'PENDING_APPROVAL', metadata: null,
    })
    mockAgentRunUpdate.mockResolvedValue({})

    await handleRunReject({ runId: 'run-2' })

    expect(mockTranscriptEntryCreate).not.toHaveBeenCalled()
    expect(mockSiteStreamStatus).toHaveBeenCalledWith(expect.objectContaining({ agentHandle: 'agent-1' }))
  })
})

describe('run.approve', () => {
  // The run approved is the newest of its session (nextRunApproval.test.ts has an overtaken one).
  beforeEach(() => mockAgentRunFindFirst.mockResolvedValue({ id: 'run-1' }))

  it('flips a PENDING_APPROVAL run to APPROVED, stamping manifestDecidedAt', async () => {
    mockAgentRunFindUnique.mockResolvedValue({
      id: 'run-1', taskId: 'task-1', manifestStatus: 'PENDING_APPROVAL',
      pendingManifest: { tools: [{ name: 'web_fetch' }], bashPatterns: [] },
    })
    mockAgentRunUpdate.mockResolvedValue({})

    const result = await handleRunApprove({ runId: 'run-1' })

    expect(result).toEqual({ approved: true })
    expect(mockAgentRunUpdate).toHaveBeenCalledWith({
      where: { id: 'run-1' },
      data: { manifestStatus: 'APPROVED', manifestDecidedAt: expect.any(Date) },
    })
  })

  it('records who approved it, when hq names them', async () => {
    mockAgentRunFindUnique.mockResolvedValue({
      id: 'run-1', taskId: 'task-1', manifestStatus: 'PENDING_APPROVAL', pendingManifest: { tools: [], bashPatterns: [] },
    })
    mockAgentRunUpdate.mockResolvedValue({})

    await handleRunApprove({ runId: 'run-1', decidedBy: 'user-9' })

    expect(mockAgentRunUpdate).toHaveBeenCalledWith({
      where: { id: 'run-1' },
      data: { manifestStatus: 'APPROVED', manifestDecidedAt: expect.any(Date), manifestDecidedById: 'user-9' },
    })
  })

  it('leaves pendingManifest untouched — the next run of the task or conversation is given it', async () => {
    mockAgentRunFindUnique.mockResolvedValue({
      id: 'run-1', taskId: 'task-1', manifestStatus: 'PENDING_APPROVAL',
      pendingManifest: { tools: [{ name: 'web_fetch' }], bashPatterns: [] },
    })
    mockAgentRunUpdate.mockResolvedValue({})

    await handleRunApprove({ runId: 'run-1' })

    const call = mockAgentRunUpdate.mock.calls[0][0]
    expect(call.data).not.toHaveProperty('pendingManifest')
    expect(call.data).not.toHaveProperty('approvedManifest')
  })

  it('returns { approved: false } and writes nothing when the run does not exist', async () => {
    mockAgentRunFindUnique.mockResolvedValue(null)

    const result = await handleRunApprove({ runId: 'nope' })

    expect(result).toEqual({ approved: false })
    expect(mockAgentRunUpdate).not.toHaveBeenCalled()
  })

  it('returns { approved: false } and writes nothing when the run is not PENDING_APPROVAL', async () => {
    mockAgentRunFindUnique.mockResolvedValue({ id: 'run-1', taskId: 'task-1', manifestStatus: 'APPROVED' })

    const result = await handleRunApprove({ runId: 'run-1' })

    expect(result).toEqual({ approved: false })
    expect(mockAgentRunUpdate).not.toHaveBeenCalled()
  })
})
