/**
 * What a container is labelled with, and stopAgent, which removes an agent's
 * containers by those labels.
 * The set-up is shared with AgentContainerManager.test.ts through
 * agentContainerManagerHarness.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:child_process', () => ({
  execFile: vi.fn(),
}))

vi.mock('../credentialFile', () => import('./fakeCredentialFile'))
vi.mock('../homeFolder', () => import('./fakeHomeFolder'))
vi.mock('node:fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    // openCodeConfigMounts.ts checks each mount point's parts before creating them.
    lstat: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
    access: vi.fn().mockResolvedValue(undefined),
    // boundaryClaudeHome.ts writes the run's credential through a temp file
    // and an atomic rename rather than straight onto the destination.
    writeFile: vi.fn().mockResolvedValue(undefined),
    rename: vi.fn().mockResolvedValue(undefined),
    unlink: vi.fn().mockResolvedValue(undefined),
    // A run granted no subscription takes the previous run's document away.
    rm: vi.fn().mockResolvedValue(undefined),
    // The credential files are READ (not just probed), to compare expiresAt.
    // Defaults to ENOENT for every path — an empty home and an unexpired
    // check, which is what every test below that doesn't care about
    // credentials wants.
    readFile: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
  },
}))

vi.mock('../../../server/utils/logger', () => ({
  Logger: vi.fn().mockImplementation(function () { return ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }) }),
}))

// SC-349: agentCredentials.ts now sends a site.credentialHealth event through
// the live hq channel on a dead grant — mocked at the module boundary
// (matching how AgentEngine's own tests mock SiteStreamEmitter) rather than
// pulling hqConnection.ts's real transitive chain (ws, the Prisma client, the
// channel registry) into a container-lifecycle test file.
vi.mock('../../../server/hq/hqConnection', () => ({
  hqConnectionManager: { sendEvent: vi.fn() },
}))

// Severed from hq's version in phase 5d-2: the LLM API key used to come
// from providerService.getLlmApiKey (hq's own Provider table, fetched
// internally) — now it's ContainerContext.credential, passed straight in by the
// caller (pre-resolved by hq at dispatch). Tests below set it directly on the
// ctx object instead of mocking a fetch.
import { AgentContainerManager } from '../AgentContainerManager'
import {
  mockExecFile, EMPTY_MOUNTS, SESSION_ID, ALPHA_RW, BETA_RW, ADA_RW, ALPHA_RW_NAME, BETA_RW_NAME, NO_CTX, ctx,
  mockDockerFirstStart, mockDockerSequence, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

describe('container labels @SC-326', () => {
  it('puts no agent, session or task in the name', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    const name = await mgr.ensureRunning(
      ALPHA_RW,
      ctx({ handle: 'coder', sessionId: 'sess-secret', invokerUserId: 'user-42', taskId: 'task-7' }),
      EMPTY_MOUNTS,
    )

    expect(name).not.toContain('coder')
    expect(name).not.toContain('sess-secret')
    expect(name).not.toContain('task-7')
    expect(name).not.toContain('user-42')
    // The name is the boundary and nothing else.
    expect(name).toBe(ALPHA_RW_NAME)
  })

  it('still carries session, agent, invoker and task as labels', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(
      ALPHA_RW,
      ctx({ invokerUserId: 'user-42', taskId: 'task-7' }),
      EMPTY_MOUNTS,
    )

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain('--label')
    expect(runArgs).toContain(`agenthix.session=${SESSION_ID}`)
    expect(runArgs).toContain('agenthix.agent=coder')
    expect(runArgs).toContain('agenthix.invoker=user-42')
    expect(runArgs).toContain('agenthix.task=task-7')
  })

  it('carries the boundary as a label too, so the sweeps never parse it out of a name', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ADA_RW, NO_CTX, EMPTY_MOUNTS)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain('agenthix.owner=user:user-ada')
  })

  it('an unattended run has no invoker label', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({ invokerUserId: null, taskId: null }), EMPTY_MOUNTS)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs.join(' ')).not.toContain('agenthix.invoker=')
    expect(runArgs.join(' ')).not.toContain('agenthix.task=')
    // Session, agent and owner labels are always present, context-independent
    expect(runArgs).toContain(`agenthix.session=${SESSION_ID}`)
    expect(runArgs).toContain('agenthix.agent=coder')
    expect(runArgs).toContain('agenthix.owner=project:proj-alpha')
  })
})

describe('stopAgent @SC-325', () => {
  it('stopAgent removes every container labeled with the agent, by NAME, scoped to this install\'s compose project', async () => {
    const mgr = new AgentContainerManager()
    mockDockerSequence({ stdout: `${ALPHA_RW_NAME}\n${BETA_RW_NAME}\n` }, {}, {})

    await mgr.stopAgent('coder')

    // HOST_NAMESPACE='agenthix' (beforeEach) → the agents' group is 'agenthix-agents'
    // Names, not ids — so each removed container's state entry can be pruned by name.
    expect(mockExecFile.mock.calls[0][1]).toEqual(
      ['ps', '-a', '--filter', 'label=agenthix.agent=coder', '--filter', 'label=com.docker.compose.project=agenthix-agents', '--format', '{{.Names}}']
    )
    expect(mockExecFile.mock.calls[1][1]).toEqual(['rm', '-f', ALPHA_RW_NAME])
    expect(mockExecFile.mock.calls[2][1]).toEqual(['rm', '-f', BETA_RW_NAME])
  })

  it('stopAgent scopes the filter to a different install when HOST_NAMESPACE differs', async () => {
    process.env.HOST_NAMESPACE = 'agenthix-local'
    const mgr = new AgentContainerManager()
    mockExecFile.mockImplementationOnce((_cmd, _args, cb: any) => cb(null, '', ''))

    await mgr.stopAgent('coder')

    expect(mockExecFile.mock.calls[0][1]).toEqual(
      ['ps', '-a', '--filter', 'label=agenthix-local.agent=coder', '--filter', 'label=com.docker.compose.project=agenthix-local-agents', '--format', '{{.Names}}']
    )
  })

  it('stopAgent does not throw when docker is unavailable, and reports nothing was confirmed removed', async () => {
    const mgr = new AgentContainerManager()
    mockExecFile.mockImplementationOnce((_cmd, _args, cb: any) => cb(new Error('docker not found'), '', ''))

    await expect(mgr.stopAgent('coder')).resolves.toEqual({ allRemoved: false })
  })

  it('stopAgent skips a container with a live run, leaves it in place, and reports allRemoved: false — the idle sibling is still removed', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()
    const idleName = await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
    const activeName = await mgr.ensureRunning(BETA_RW, NO_CTX, EMPTY_MOUNTS)
    mgr.markRunStart(activeName) // this boundary has a live run in flight

    mockDockerSequence({ stdout: `${idleName}\n${activeName}\n` })
    const callsBeforeStop = mockExecFile.mock.calls.length
    const result = await mgr.stopAgent('coder')

    expect(result).toEqual({ allRemoved: false })
    // Only one `rm -f` fired by stopAgent itself — for the idle container, never
    // the active one. (Slicing from callsBeforeStop excludes the pre-start `rm -f`
    // each ensureRunning() call above already issued as its own stale-container cleanup.)
    const rmCalls = mockExecFile.mock.calls
      .slice(callsBeforeStop)
      .filter(c => (c[1] as string[])[0] === 'rm')
      .map(c => c[1] as string[])
    expect(rmCalls).toEqual([['rm', '-f', idleName]])
  })

  it('stopAgent prunes each removed container\'s state entry — "pruned on removal" made true', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()
    const name = await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
    mgr.markRunStart(name)  // give it activity — proves pruning isn't just "never had state"
    mgr.markRunEnd(name)

    mockDockerSequence({ stdout: `${name}\n` }, {})
    await mgr.stopAgent('coder')

    // With the state entry pruned, a subsequent ensureRunning can't reuse via a
    // stale isRunning=true — it must go through _start again.
    mockDockerFirstStart()
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(2)
  })
})
