/** A run whose machine is lost goes on in a new container, as the same run (runRestart.ts). */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { DEFAULT_RUN_LIMITS, type RunContextPayload } from '@agenthix/core'

const h = vi.hoisted(() => ({
  mockStatus: vi.fn(),
  mockStream: vi.fn(),
  mockWaiting: vi.fn(),
  script: null as null | ((context: any) => AsyncGenerator<any>),
  resolveAgentContext: vi.fn(),
  sessionExists: vi.fn(),
  lost: vi.fn(),
  machineOf: vi.fn(),
  watch: vi.fn(),
  api: {} as any,
  startsContainer: vi.fn(),
  endCodeWork: vi.fn(),
  scratch: [] as string[],
  mockPrisma: {
    agentRun: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    agentSession: { update: vi.fn(), findUnique: vi.fn() },
    transcriptEntry: { count: vi.fn(), create: vi.fn(), createMany: vi.fn() },
    toolCallLog: { findMany: vi.fn() },
  },
}))
const mockPrisma = h.mockPrisma
vi.mock('#db', () => ({ prisma: h.mockPrisma }))

vi.mock('../agentUtils', async () => {
  const actual = await vi.importActual<any>('../agentUtils')
  return { ...actual, resolveAgentContext: h.resolveAgentContext }
})

vi.mock('../../../server/storage/primaryLocationService', () => ({
  resolvePrimaryLocation: vi.fn(() => ({ ownerType: 'user', ownerId: 'u1' })),
  getLocationCwd: vi.fn().mockResolvedValue('/tmp/agenthix-test-cwd'),
}))

vi.mock('../../agentDiskPaths', () => ({
  getSiteRoot: vi.fn(() => '/site'),
  AGENT_CONTAINER_CLAUDE_HOME: '/home/appuser/.claude',
}))

// The site now creates the agent's workspace directory itself at launch
// (hq no longer provisions a site's disk) — mkdir is mocked so this doesn't
// touch the real filesystem.
vi.mock('../credentialFile', () => import('./fakeCredentialFile'))
vi.mock('../homeFolder', () => import('./fakeHomeFolder'))
vi.mock('node:fs/promises', () => ({
  // rm: a run's scratch folder is removed as the run ends (runScratch.ts).
  default: { mkdir: vi.fn().mockResolvedValue(undefined), rm: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('../../AgentPromptBuilder', () => ({
  AgentPromptBuilder: vi.fn().mockImplementation(function () { return ({
    buildChatPrompt: vi.fn().mockResolvedValue({ systemPrompt: 'system prompt' }),
    buildTaskPrompt: vi.fn().mockResolvedValue({ systemPrompt: 'system prompt' }),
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
  verifyHqToken: vi.fn().mockResolvedValue({
    sessionId: 'sess-1', agentId: 'agent-1', projectId: null, taskId: null, siteId: 'site-1',
    userId: 'u1', workspaceId: null, role: null,
    permissions: { bypassed: true, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
    exp: Math.floor(Date.now() / 1000) + 900,
  }),
}))

vi.mock('../../../server/siteConfig', () => ({
  getAgentFacingSiteUrl: vi.fn(() => ''),
}))

vi.mock('../SiteStreamEmitter', () => ({
  siteStream: { stream: h.mockStream, status: h.mockStatus, waiting: h.mockWaiting },
}))

vi.mock('../selectRuntime', () => ({
  selectRuntime: vi.fn().mockImplementation(function () { return ({
    sessionExists: h.sessionExists,
    run: (context: any) => h.script!(context),
  }) }),
}))

vi.mock('../containerPrep', async importOriginal => ({
  ...(await importOriginal<typeof import('../containerPrep')>()),
  prepareAgentContainer: vi.fn(async (...given: any[]) => {
    // As the container's start does: it waits for one that was given up, and learns the new one's id.
    const { agentContainerManager } = await import('../AgentContainerManager')
    await agentContainerManager.untilStopped('c1', given[7])
    h.startsContainer()
    return { containerName: 'c1', mounts: { folders: [], readOnly: [] }, primaryContainerPath: '/work' }
  }),
}))
vi.mock('../../cluster/here', () => ({ inCluster: () => true, hereInCluster: () => ({ api: h.api, site: { machine: 'home' } }) }))
vi.mock('../../cluster/startAgent', () => ({ machineOf: h.machineOf }))
vi.mock('../containers', async () => {
  const { clusterContainers } = await import('../../cluster/containers')
  return {
  containers: () => ({ run: async () => ({ stdout: '', stderr: '' }), list: async () => [], remove: clusterContainers(h.api, { machine: 'home', root: '/nowhere' }).remove }),
  lostMachines: () => ({ watch: h.watch }),
  }
})
vi.mock('../../../server/branches/codeWorkRun', async importOriginal => ({ ...(await importOriginal<object>()), endCodeWork: h.endCodeWork, startCodeWork: async () => {}, codeWorkIsOn: () => {},
  resolveCodeWork: async () => ({ copyId: 'copy', copyDir: '/tmp', branch: 'b', placed: { ref: {} } }) }))

vi.mock('../../../server/artefacts/runScratch', async importOriginal => ({ ...(await importOriginal<object>()),
  registerRunScratch: async (id: string) => { h.scratch.push(`made ${id}`) }, releaseRunScratch: async (id: string) => { h.scratch.push(`gone ${id}`) } }))

import { verifyHqToken } from '../../../server/identity/verifyHqToken'
import { EventEmitter } from 'node:events'
import { ClusterError } from '../../cluster/api'
import { clusterContainers } from '../../cluster/containers'
import { podSeen } from '../../cluster/lostLines'
import { gateRunContext, gateRunStopped } from '../toolGateRuns'
import { continuePrompt, MOST_RESTARTS, RECONNECT_NOTICE, RESTART_NOTICE } from '../runRestart'
import { agentEngine } from '../AgentEngine'
import { agentContainerManager } from '../AgentContainerManager'

const AGENT_FIXTURE = {
  id: 'agent-1', handle: 'test-agent', name: 'Test Agent', role: 'worker',
  defaultModel: 'claude-x', runtime: 'opencode', approval: 'bypassed',
  allowedTools: [], allowedBashPatterns: [], isKernel: false,
}
const SESSION_FIXTURE = {
  id: 'sess-1', userId: 'u1', model: null,
  primaryOwnerType: null, primaryOwnerId: null, primaryWorkspaceId: null,
  taskId: null, sessionType: 'chat',
}
const dispatchContext = (): RunContextPayload => ({
  agent: AGENT_FIXTURE as any,
  chat: { sessionContext: null },
  mounts: { ownerSlugs: {} },
  riskRules: null,
  packages: {
    agent: { kind: 'agent', key: 'agent-1', digest: 'a'.repeat(64) },
    org: null,
    platform: { kind: 'platform', key: 'platform', digest: 'b'.repeat(64) },
  },
})

const row = { id: 'run-1', status: 'PENDING', sessionId: 'sess-1', agentId: 'agent-1', taskId: null, inputText: 'hi', approvedManifest: { tools: [], bashPatterns: [], approvedAt: 't' } }
const updates = () => mockPrisma.agentRun.update.mock.calls.map(([a]) => a.data as Record<string, unknown>)
const transcript = () => mockPrisma.transcriptEntry.createMany.mock.calls.flatMap(([a]) => a.data as Array<Record<string, any>>).map(r => r.kind ?? r.content)
const frames = () => h.mockStatus.mock.calls.map(([f]) => f.status)
const run = (over: Partial<RunContextPayload> = {}) => agentEngine.run('run-1', { dispatchContext: { ...dispatchContext(), ...over }, capabilityJwt: 'jwt', runLimits: DEFAULT_RUN_LIMITS })

/** What each of its containers was asked, and what happens in it. */
let asked: { prompt: string; isNewSession: boolean }[]
const inTurn = (...turns: Array<(context: any) => AsyncGenerator<any>>) => {
  h.script = context => {
    asked.push({ prompt: context.prompt, isNewSession: context.isNewSession })
    return turns[Math.min(asked.length, turns.length) - 1]!(context)
  }
}
async function* cutOff() {
  yield { type: 'text_delta', textDelta: 'Looking.' }
  yield { type: 'tool_call', toolUseId: 'c1', toolName: 'bash', toolInput: { command: 'npm test' } }
  throw new Error('Claude Code process ended during the turn')
}
async function* finished() {
  yield { type: 'text_delta', textDelta: 'Done.' }
  yield { type: 'status', status: 'completed' }
}

beforeEach(() => {
  vi.clearAllMocks()
  asked = []
  h.scratch = []
  let status = 'PENDING'
  mockPrisma.agentRun.findUnique.mockImplementation(async () => ({ ...row, status }))
  mockPrisma.agentRun.update.mockImplementation(async ({ data }: any) => { status = data.status ?? status })
  mockPrisma.agentRun.updateMany.mockImplementation(async ({ data }: any) => { status = data.status ?? status; return { count: 1 } })
  mockPrisma.agentSession.findUnique.mockResolvedValue(SESSION_FIXTURE)
  mockPrisma.agentSession.update.mockResolvedValue({ totalInputTokens: 0, totalOutputTokens: 0, totalCacheReadTokens: 0, totalCacheWriteTokens: 0 })
  mockPrisma.toolCallLog.findMany.mockResolvedValue([])
  mockPrisma.transcriptEntry.count.mockResolvedValue(0)
  h.resolveAgentContext.mockResolvedValue({ agent: AGENT_FIXTURE, session: SESSION_FIXTURE })
  h.sessionExists.mockResolvedValue(true)
  h.watch.mockResolvedValue({ lost: h.lost, stop: vi.fn() })
  h.machineOf.mockResolvedValueOnce('other').mockResolvedValue('home')
  h.lost.mockResolvedValue(true)
})

describe('a run whose machine is lost @SC-2635', () => {
  it('goes on as the same run, with what it did on both machines on record', async () => {
    inTurn(cutOff, finished)
    expect(await run()).toEqual({ status: 'COMPLETED' })
    expect(asked).toEqual([{ prompt: 'hi', isNewSession: true }, { prompt: continuePrompt('hi'), isNewSession: false }])
    expect(frames()).toEqual(['RUNNING', 'COMPLETED'])
    expect(transcript()).toEqual(['bash', 'Looking.\n\nDone.'])
    expect(updates().filter(u => 'startedAt' in u)).toHaveLength(1)
    expect(updates().filter(u => 'machine' in u)).toEqual([{ machine: 'other', awayFromHome: true }, { machine: 'home', awayFromHome: false }])
    expect(h.mockStream).toHaveBeenCalledWith(expect.objectContaining({ name: 'agentRunNotice', data: { runId: 'run-1', notice: RESTART_NOTICE } }))
  })

  it("keeps the artefacts it was making until it ends, however that comes", async () => {
    inTurn(cutOff, finished)
    await run()
    expect(h.scratch).toEqual(['made run-1', 'made run-1', 'gone run-1'])

    // A launch that fails before it reaches them.
    h.scratch = []
    h.machineOf.mockReset().mockResolvedValue('other')
    mockPrisma.agentRun.findUnique.mockResolvedValue(row)
    vi.mocked(verifyHqToken).mockResolvedValueOnce(await verifyHqToken('jwt')).mockRejectedValueOnce(new Error('expired'))
    inTurn(cutOff)
    expect(await run()).toEqual({ status: 'FAILED' })
    expect(h.scratch).toEqual(['made run-1', 'gone run-1'])
  })

  it('starts its message afresh when the harness had recorded nothing', async () => {
    h.sessionExists.mockResolvedValue(false)
    inTurn(cutOff, finished)
    expect(await run()).toEqual({ status: 'COMPLETED' })
    expect(asked[1]).toEqual({ prompt: 'hi', isNewSession: true })
  })

  it('goes on with the capability as it was renewed last', async () => {
    const script = [cutOff, finished]
    h.script = context => {
      context.capability.jwt = 'renewed'
      return script.shift()!()
    }
    await run()
    expect(vi.mocked(verifyHqToken).mock.calls.map(([jwt]) => jwt)).toEqual(['jwt', 'renewed'])
  })

  it('is failed once it has lost too many', async () => {
    h.machineOf.mockReset().mockResolvedValue('other')
    inTurn(cutOff)
    expect(await run()).toEqual({ status: 'FAILED' })
    expect(asked).toHaveLength(MOST_RESTARTS + 1)
  })

  it('ends when somebody stopped it meanwhile', async () => {
    h.lost.mockImplementation(async () => { await agentEngine.cancelRun('run-1'); return true })
    inTurn(cutOff, finished)
    expect((await run())?.status).not.toBe('COMPLETED')
    expect(asked).toHaveLength(1)
    expect(frames().at(-1)).not.toBe('RUNNING')
  })
})

it('a run that failed for a reason of its own is failed, and one at home asks nothing of its machine @SC-2635', async () => {
  h.lost.mockResolvedValue(false)
  inTurn(cutOff)
  expect(await run()).toEqual({ status: 'FAILED' })
  expect(asked).toHaveLength(1)

  mockPrisma.agentRun.findUnique.mockResolvedValue(row)
  h.watch.mockClear()
  expect(await run()).toEqual({ status: 'FAILED' })
  expect(h.watch).not.toHaveBeenCalled()
})

describe('a run whose connection is lost while its agent goes on @SC-2635', () => {
  /** The container's pod, which its machine takes away once it says that all in it has ended. */
  let pod: { uid: string; going?: boolean } | null
  let pods = 0
  let sockets: EventEmitter[]
  let calls: { method: string; body?: any }[]
  const socket = () => Object.assign(new EventEmitter(), {
    readyState: 1, OPEN: 1, isPaused: false, ping() {}, pause() {}, resume() {}, close() {}, terminate() {},
    send: (_: unknown, done: (e?: Error) => void) => done(),
  })
  const notices = () => h.mockStream.mock.calls.map(([e]) => e).filter(e => e.name === 'agentRunNotice').map(e => e.data.notice as string)

  beforeEach(() => {
    pod = null
    h.startsContainer.mockReset().mockImplementation(() => { pod = { uid: `pod ${++pods}` }; podSeen('c1', pod.uid) })
    sockets = []
    calls = []
    h.machineOf.mockReset().mockResolvedValue('home')
    h.api = {
      call: async (method: string, _path: string, ask: any) => {
        calls.push({ method, body: ask?.body })
        if (!pod) throw new ClusterError(404, 'not found')
        if (method === 'DELETE') pod.going = true
        return { metadata: { uid: pod.uid, name: 'run', namespace: 'n' }, spec: { nodeName: 'home', containers: [] }, status: { phase: 'Running' } }
      },
      socket: () => { const s = socket(); sockets.push(s); setTimeout(() => s.emit('open')); return s },
    }
  })

  /** A turn whose harness is reached over the cluster's exec, as OpenCode's is, until that connection drops. */
  async function* dropped() {
    const child = clusterContainers(h.api, { machine: 'home', root: '/nowhere' }).open('c1', ['node', 'relay'])
    const gone = new Promise<void>(r => child.once('close', () => r()))
    child.on('error', () => {})
    child.stdout!.resume()
    child.stderr!.resume()
    yield { type: 'text_delta', textDelta: 'Looking.' }
    await new Promise(r => setTimeout(r, 5))
    sockets.at(-1)!.emit('close', 1006)
    await gone
    yield { type: 'status', status: 'failed', error: 'The turn ended because the OpenCode relay stopped.' }
  }

  it('goes on as the same run, and only once its machine says that the first agent has ended', async () => {
    let may: unknown
    inTurn(dropped, async function* (context: any) {
      may = { stopped: gateRunStopped('run-1'), known: gateRunContext('run-1') === context }
      yield* finished()
    })
    const going = run({ codeWork: {} as never })
    await vi.waitFor(() => expect(pod?.going).toBe(true))
    // Forced, the cluster would forget it while it still runs.
    expect(calls.find(c => c.method === 'DELETE')!.body.gracePeriodSeconds).toBeGreaterThan(0)
    await new Promise(r => setTimeout(r, 400))
    expect(asked).toHaveLength(1)
    // Meanwhile nothing the first one asks for is allowed.
    expect(gateRunStopped('run-1')).toBe(true)
    // And its branch isn't given back, which the first one may still write to.
    expect(h.endCodeWork).not.toHaveBeenCalled()
    pod = null
    expect(await going).toEqual({ status: 'COMPLETED' })
    expect(asked).toHaveLength(2)
    expect(frames()).toEqual(['RUNNING', 'COMPLETED'])
    expect(notices()).toEqual([RECONNECT_NOTICE])
    // It can call its tools and its model.
    expect(may).toEqual({ stopped: false, known: true })
  })

  it('starts no second agent while the first may still run, and ends when somebody stops it', async () => {
    inTurn(dropped, finished)
    const going = run()
    await vi.waitFor(() => expect(pod?.going).toBe(true))
    await vi.waitFor(() => expect(h.mockWaiting).toHaveBeenLastCalledWith(expect.objectContaining({ waiting: true, reason: 'ending' })), 8000)
    await agentEngine.cancelRun('run-1', undefined, 'Sam')
    expect(await going).toEqual({ status: 'CANCELLED' })
    expect(h.mockStatus.mock.calls.at(-1)![0].error).toBe('Stopped by Sam')
    expect(asked).toHaveLength(1)
    expect(h.mockWaiting).toHaveBeenLastCalledWith(expect.objectContaining({ waiting: false, reason: 'ending' }))
    pod = null
  }, 20_000)

  it('leaves no agent at work when it is stopped over a connection that is dead, and keeps its branch until that has ended', async () => {
    inTurn(async function* (context: any) {
      const child = clusterContainers(h.api, { machine: 'home', root: '/nowhere' }).open('c1', ['node', 'relay'])
      child.on('error', () => {})
      const line = sockets.at(-1)! as any
      line.terminate = () => line.emit('close', 1006)
      child.stdout!.resume()
      child.stderr!.resume()
      yield { type: 'text_delta', textDelta: 'Looking.' }
      await new Promise<void>(r => context.abortSignal.addEventListener('abort', () => r()))
      child.kill()
      yield { type: 'status', status: 'cancelled' }
    })
    const going = run({ codeWork: {} as never })
    await vi.waitFor(() => expect(asked).toHaveLength(1))
    await new Promise(r => setTimeout(r, 50))
    await agentEngine.cancelRun('run-1')
    expect(await going).toEqual({ status: 'CANCELLED' })
    expect(pod?.going).toBe(true)
    expect(h.endCodeWork).not.toHaveBeenCalled()
    pod = null
    await agentContainerManager.whenEnded('c1')
    await vi.waitFor(() => expect(h.endCodeWork).toHaveBeenCalledTimes(1))
  }, 20_000)

  it('is failed once it was lost too often, and at once when its agent ended by itself', async () => {
    inTurn(async function* () { setTimeout(() => { pod = null }, 100); yield* dropped() })
    expect(await run()).toEqual({ status: 'FAILED' })
    expect(asked).toHaveLength(MOST_RESTARTS + 1)
    // The last one is ended too: the next message starts no agent beside it.
    await agentContainerManager.whenEnded('c1')
    expect(new Set(calls.filter(c => c.method === 'DELETE').map(c => c.body.preconditions.uid)).size).toBe(MOST_RESTARTS + 1)

    mockPrisma.agentRun.findUnique.mockResolvedValue(row)
    calls = []
    asked = []
    inTurn(cutOff)
    expect(await run()).toEqual({ status: 'FAILED' })
    expect(asked).toHaveLength(1)
    expect(calls.filter(c => c.method === 'DELETE')).toEqual([])
  }, 20_000)
})
