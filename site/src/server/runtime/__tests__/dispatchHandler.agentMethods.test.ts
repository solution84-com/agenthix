/**
 * Dispatch handler unit tests (plan 5d-2 task 8) — the methods hq sends about an
 * agent rather than a run: agent.stop, agent.removeDirectory and
 * agent.promptPreview. Only prisma, the engine and the stream emitter are mocked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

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

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { handleAgentStop, handleAgentRemoveDirectory, handleAgentPromptPreview } from '../dispatchHandler'
import { AGENT_CONFIG, CONTEXT, resetDispatchMocks } from './dispatchHandlerHarness'

beforeEach(resetDispatchMocks)

describe('agent.stop', () => {
  it('delegates to agentContainerManager.stopAgent', async () => {
    mockStopAgent.mockResolvedValue(undefined)
    await handleAgentStop({ handle: 'agent-1-handle' })
    expect(mockStopAgent).toHaveBeenCalledWith('agent-1-handle')
  })
})

// hq owns the agent row; this site owns the disk whatever is left under an
// agent's own name sits on, so the removal that used to happen from hq is
// asked for here. The path is this site's to derive — hq names the agent and
// nothing else. The fixture below is the shape an upgraded install still has
// under `agents/<handle>/`; nothing writes there now.
describe('agent.removeDirectory', () => {
  let sandbox: string
  const originalSiteRoot = process.env.SITE_ROOT

  beforeEach(async () => {
    sandbox = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-remove-'))
    process.env.SITE_ROOT = path.join(sandbox, 'site')
    await fs.mkdir(path.join(sandbox, 'site/agents/scout/home/.claude'), { recursive: true })
    await fs.writeFile(path.join(sandbox, 'site/agents/scout/home/.claude/.credentials.json'), '{}', 'utf-8')
    await fs.mkdir(path.join(sandbox, 'site/agents/keeper'), { recursive: true })
    await fs.mkdir(path.join(sandbox, 'outside'), { recursive: true })
    await fs.writeFile(path.join(sandbox, 'outside/keep.md'), 'outside', 'utf-8')
  })

  afterEach(async () => {
    if (originalSiteRoot === undefined) delete process.env.SITE_ROOT
    else process.env.SITE_ROOT = originalSiteRoot
    await fs.rm(sandbox, { recursive: true, force: true })
  })

  it('removes the one directory the handle names, and nothing beside it', async () => {
    expect(await handleAgentRemoveDirectory({ handle: 'scout' })).toEqual({ removed: true })

    await expect(fs.stat(path.join(sandbox, 'site/agents/scout'))).rejects.toThrow()
    await expect(fs.stat(path.join(sandbox, 'site/agents/keeper'))).resolves.toBeTruthy()
    expect(await fs.readFile(path.join(sandbox, 'outside/keep.md'), 'utf-8')).toBe('outside')
  })

  it('answers removed: false for an agent that never ran here, without failing', async () => {
    expect(await handleAgentRemoveDirectory({ handle: 'never-ran' })).toEqual({ removed: false })
  })

  it.each(['', '.', '..', 'a/b', '../../outside'])(
    'refuses the handle %j, which names no single directory inside this site\'s agents root',
    async (handle) => {
      await expect(handleAgentRemoveDirectory({ handle })).rejects.toThrow()

      await expect(fs.stat(path.join(sandbox, 'site/agents/scout'))).resolves.toBeTruthy()
      expect(await fs.readFile(path.join(sandbox, 'outside/keep.md'), 'utf-8')).toBe('outside')
    },
  )

  // The direct-child check is lexical, so a symlink AT agents/<handle> passes
  // it. What keeps that safe is `fs.rm`'s own behaviour — it lstats, so it
  // unlinks the link and never walks into the target. Pinned here because the
  // handler leans on it instead of a second containment check.
  it('unlinks a symlinked agent directory without following it out of the root', async () => {
    await fs.symlink(path.join(sandbox, 'outside'), path.join(sandbox, 'site/agents/linked'))

    expect(await handleAgentRemoveDirectory({ handle: 'linked' })).toEqual({ removed: true })

    await expect(fs.lstat(path.join(sandbox, 'site/agents/linked'))).rejects.toThrow()
    expect(await fs.readFile(path.join(sandbox, 'outside/keep.md'), 'utf-8')).toBe('outside')
  })

  it('drops a path hq supplied and derives its own, so nothing outside is removed', async () => {
    await handleAgentRemoveDirectory({ handle: 'scout', path: path.join(sandbox, 'outside') })

    await expect(fs.stat(path.join(sandbox, 'site/agents/scout'))).rejects.toThrow()
    expect(await fs.readFile(path.join(sandbox, 'outside/keep.md'), 'utf-8')).toBe('outside')
  })
})

describe('agent.promptPreview', () => {
  const SECTIONS = [
    { key: 'identity', label: 'Identity', content: 'You are Agent.', editable: false },
    { key: 'profile', label: 'Profile', content: '', editable: true },
  ]

  it('returns the flattened prompt and the sections it was built from (chat)', async () => {
    mockBuildChatSections.mockResolvedValue(SECTIONS)
    const result = await handleAgentPromptPreview({ agent: AGENT_CONFIG, sessionType: 'chat', packages: CONTEXT.packages })
    expect(result).toEqual({ prompt: 'You are Agent.', sections: SECTIONS })
  })

  it('builds a task preview from the task sections, skipping empty ones', async () => {
    mockBuildTaskSections.mockResolvedValue([
      { key: 'identity', label: 'Identity', content: 'You are Agent.', editable: false },
      { key: 'profile', label: 'Profile', content: '', editable: true },
      { key: 'task', label: 'Task', content: 'Do the thing.', editable: false },
    ])
    const result = await handleAgentPromptPreview({ agent: AGENT_CONFIG, sessionType: 'task', packages: CONTEXT.packages })
    expect(result.prompt).toBe('You are Agent.\n\n---\n\nDo the thing.')
    expect(result.sections).toHaveLength(3)
    expect(mockBuildChatSections).not.toHaveBeenCalled()
  })
})
