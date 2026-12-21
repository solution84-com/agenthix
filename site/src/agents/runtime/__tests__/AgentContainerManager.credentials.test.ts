/**
 * How a run's model credential reaches its container, and that it does not
 * outlive the run.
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
  mockExecFile, mockFs, credentialWrites, ALPHA_CLAUDE, API_KEY, EMPTY_MOUNTS, ALPHA_RW, ALPHA_RW_NAME, NO_CTX, ctx,
  mockDockerFirstStart, mockDockerWithRunningToggle, subcommands, runArgvFor, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

/**
 * A credential must not outlive the authority that granted it. Its removal at
 * the end of a run follows the home's own count of runs using it, not the
 * container's, and is covered where it lives (runCleanup.test.ts). What is
 * left here is the arrival half, inside `ensureRunning`.
 */
describe("a run's credential does not outlive the run", () => {
  const HOME = ALPHA_CLAUDE
  const DOCUMENT = `${HOME}/.credentials.json`
  const SUBSCRIPTION = { kind: 'subscription' as const, provider: 'anthropic' as const, oauthJson: JSON.stringify({ claudeAiOauth: { expiresAt: 5_000 } }), grantId: 'grant-1', loginId: 'login-1' }

  it('is no longer removed by the container ending — the home count decides', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const name = await mgr.ensureRunning(ALPHA_RW, ctx({ credential: SUBSCRIPTION }), EMPTY_MOUNTS)
    expect(credentialWrites()).toHaveLength(1)   // it really was written
    mgr.markRunStart(name)
    mockFs.rm.mockClear()

    mgr.markRunEnd(name)

    expect(mockFs.rm).not.toHaveBeenCalledWith(DOCUMENT, { force: true })
  })

  it('a later run in the same boundary, granted no subscription, still finds nothing', async () => {
    // Belt and braces with the removal above: even if the end-of-run clear
    // never happened — a crashed process, a failed unlink — the next run takes
    // the document away on arrival rather than inheriting it.
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    await mgr.ensureRunning(ALPHA_RW, ctx({ credential: SUBSCRIPTION }), EMPTY_MOUNTS)
    mockFs.rm.mockClear()

    await mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-2', credential: { kind: 'apiKey', provider: 'anthropic', apiKey: API_KEY } }), EMPTY_MOUNTS)

    expect(mockFs.rm).toHaveBeenCalledWith(DOCUMENT, { force: true })
  })
})


/**
 * Spec §6.3: no credential is in the container's environment. An API key is
 * given to the `claude` process's own `docker exec` (model vendor
 * independence spec §1), so the container's other processes never inherit it
 * and a run with another key is not served this container's. A subscription
 * login is an OAuth document, not a key; it reaches the container as a file,
 * written into the boundary's own Claude home before the run starts
 * (boundaryClaudeHome.ts).
 */
describe('a run\'s credential reaches the container by the route its kind allows', () => {
  it('gives an API key to no container, and skips the OAuth probe', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({ credential: { kind: 'apiKey', provider: 'anthropic', apiKey: API_KEY } }), EMPTY_MOUNTS)

    const argv = runArgvFor(ALPHA_RW_NAME) ?? []
    expect(argv).not.toContain('ANTHROPIC_API_KEY')
    expect(subcommands()).not.toContain('exec')
  })

  // R-118: an argv element is readable by every user on the host through the
  // process table for as long as `docker run` lives.
  it('keeps the API key out of every argv element of the docker run, and out of its environment', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({ credential: { kind: 'apiKey', provider: 'anthropic', apiKey: API_KEY } }), EMPTY_MOUNTS)

    for (const call of mockExecFile.mock.calls) {
      expect((call[1] as string[]).some(a => a.includes(API_KEY))).toBe(false)
    }
    const runCall = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')!
    expect(typeof runCall[2]).toBe('function')
  })

  it('does not put the key in the environment of any docker call that is not the run', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({ credential: { kind: 'apiKey', provider: 'anthropic', apiKey: API_KEY } }), EMPTY_MOUNTS)

    for (const call of mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] !== 'run')) {
      expect(typeof call[2]).toBe('function')
    }
  })

  it('never forwards a subscription login as a key, and still probes for OAuth files', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()
    // A live grant, so the probe passes and the argv is what the test is about.
    mockFs.readFile.mockResolvedValue(JSON.stringify({ claudeAiOauth: { expiresAt: Date.now() + 60 * 60_000 } }))

    await mgr.ensureRunning(
      ALPHA_RW,
      ctx({ credential: { kind: 'subscription', provider: 'anthropic', oauthJson: '{"claudeAiOauth":{"accessToken":"secret"}}', grantId: 'grant-1', loginId: 'login-1' } }),
      EMPTY_MOUNTS,
    )

    const argv = runArgvFor(ALPHA_RW_NAME) ?? []
    expect(argv.some(a => a.includes('ANTHROPIC_API_KEY'))).toBe(false)
    expect(argv.join(' ')).not.toContain('secret')
    expect(subcommands()).toContain('exec')
  })

  it('forwards nothing and probes when the run carries no credential at all', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()
    mockFs.readFile.mockResolvedValue(JSON.stringify({ claudeAiOauth: { expiresAt: Date.now() + 60 * 60_000 } }))

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    expect((runArgvFor(ALPHA_RW_NAME) ?? []).some(a => a.includes('ANTHROPIC_API_KEY'))).toBe(false)
    expect(subcommands()).toContain('exec')
  })
})
