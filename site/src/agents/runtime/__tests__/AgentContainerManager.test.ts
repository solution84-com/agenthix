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
import type { AgentMounts } from '../containerTypes'
import {
  mockExecFile, mockFs, credentialWrites, IMAGE, SITE_ROOT, ALPHA_HOME, ALPHA_CLAUDE, ALPHA_STAGING, API_KEY,
  EMPTY_MOUNTS, boundaryMounts, ALPHA_RW, ADA_RW, ALPHA_RW_NAME, NO_CTX, ctx, mockDockerFirstStart,
  mockDockerWithRunningToggle, mockDockerSequence, runArgvFor, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

describe('AgentContainerManager @SC-121', () => {
  it('containerName returns predictable name', () => {
    const mgr = new AgentContainerManager()
    expect(mgr.containerName(ALPHA_RW)).toBe(ALPHA_RW_NAME)
  })

  it('ensureRunning starts container when not running', async () => {
    const mgr = new AgentContainerManager()
    // Call 1: inspect (not found) · 2: rm -f cleanup · 3: network inspect (ADR-0066,
    // already exists — no network create) · 4: run · 5: exec credential check
    mockDockerSequence({ err: new Error('No such container') }, {}, {}, {}, {})

    const name = await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    expect(name).toBe(ALPHA_RW_NAME)
    expect(mockExecFile).toHaveBeenCalledTimes(5)
    expect(mockExecFile.mock.calls[0][1]).toEqual(
      ['inspect', '--format', '{{.State.Running}}', ALPHA_RW_NAME]
    )
    expect(mockExecFile.mock.calls[1][1]).toEqual(['rm', '-f', ALPHA_RW_NAME])
    expect(mockExecFile.mock.calls[2][1]).toEqual(['network', 'inspect', `${ALPHA_RW_NAME}-net`])
    const runArgs = mockExecFile.mock.calls[3][1] as string[]
    expect(runArgs).toContain('run')
    expect(runArgs).toContain('-d')
    expect(runArgs).toContain(ALPHA_RW_NAME)
    expect(runArgs).toContain(`${ALPHA_HOME}:/home/appuser`)
    // Must NOT contain /cwd mount — no fixed /cwd bind
    expect(runArgs.join(' ')).not.toContain(':/cwd')
    expect(runArgs).toContain(IMAGE)
    // Must NOT contain database URL or other secrets
    expect(runArgs.join(' ')).not.toContain('DATABASE_URL')
    // No owner-root mounts — mounts are at files/ or workspaces/ level
    expect(runArgs.join(' ')).not.toContain('/wiki:/wiki')
    // No platform-asset or shared-org mounts: that content arrives as packages (spec §6.5)
    expect(runArgs.join(' ')).not.toContain(':/assets')
    expect(runArgs.join(' ')).not.toContain(':/shared')
    expect(mockExecFile.mock.calls[4][1]).toEqual(
      ['exec', ALPHA_RW_NAME, 'test', '-f', '/home/appuser/.claude/.credentials.json']
    )
  })

  it('ensureRunning reuses a running container when the mount set is unchanged', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    // First call starts the container (records the mount sig), second with the same
    // mounts reuses it — no second `run`.
    const mounts: AgentMounts = boundaryMounts('projects/proj-alpha')
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)

    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(1)
  })

  it('a workspace added to the boundary does not restart its container (ADR-0079)', async () => {
    // The folders the prompt lists change when a workspace is created; the one
    // bind does not, so the container keeps running and the new workspace is
    // simply a new directory inside it.
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, boundaryMounts('projects/proj-alpha', 'rw', ['files']))
    await mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-2' }), boundaryMounts('projects/proj-alpha', 'rw', ['files', 'workspaces/ws-new']))

    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(1)
  })

  it('ensureRunning deduplicates concurrent starts for same container name', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    const [r1, r2] = await Promise.all([
      mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS),
      mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS),
    ])

    expect(r1).toBe(ALPHA_RW_NAME)
    expect(r2).toBe(ALPHA_RW_NAME)
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(1)
  })

  it('ensureRunning throws when credentials are missing from container', async () => {
    const mgr = new AgentContainerManager()
    // exec test -f — file not found (exit code 1)
    mockDockerSequence({ err: new Error('No such container') }, {}, {}, {}, { err: Object.assign(new Error('exit code 1'), { code: 1 }) })

    await expect(
      mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
    ).rejects.toThrow(/OAuth credentials not found/)
  })

  it('ensureRunning skips credential check when LLM API key is configured', async () => {
    const mgr = new AgentContainerManager()
    // No call 5 — credential check should be skipped
    mockDockerSequence({ err: new Error('No such container') }, {}, {}, {})

    const name = await mgr.ensureRunning(ALPHA_RW, ctx({ credential: { kind: 'apiKey', provider: 'anthropic', apiKey: API_KEY } }), EMPTY_MOUNTS)
    expect(name).toBe(ALPHA_RW_NAME)
    expect(mockExecFile).toHaveBeenCalledTimes(4)  // inspect + rm + network inspect + run, no credential check
    const runArgs = mockExecFile.mock.calls[3][1] as string[]
    expect(runArgs).not.toContain('ANTHROPIC_API_KEY')
  })

  // R-050, adr-0173: what the site stages for a run is in the runner's run
  // staging, outside the read-write home, mounted read-only at /run/staging on
  // the read-only root, so nothing inside can change it or move it aside.
  it("mounts the runner's run staging read-only at /run/staging, outside the read-write home", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    const argv = runArgvFor(ALPHA_RW_NAME) ?? []
    expect(argv).toContain(`${ALPHA_HOME}:/home/appuser`)
    expect(argv).toContain(`${ALPHA_STAGING}:/run/staging:ro`)
    expect(argv.some(a => a.includes('/.claude/.tmp'))).toBe(false)
    // The source exists before docker sees it, or docker creates it root-owned
    // and the site cannot stage into it.
    expect(mockFs.mkdir).toHaveBeenCalledWith(`${ALPHA_STAGING}/skills`, { recursive: true })
  })

  it("writes the run's own subscription document into the boundary's home before starting", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()
    const oauthJson = JSON.stringify({ claudeAiOauth: { expiresAt: Date.now() + 60 * 60_000 } })

    await mgr.ensureRunning(ALPHA_RW, ctx({ credential: { kind: 'subscription', provider: 'anthropic', oauthJson, grantId: 'grant-1', loginId: 'login-1' } }), EMPTY_MOUNTS)

    const home = ALPHA_CLAUDE
    expect(mockFs.mkdir).toHaveBeenCalledWith(home, { recursive: true })
    // Written to a temp file in the SAME directory as the destination, then
    // renamed onto it — never straight onto the file the container reads.
    expect(credentialWrites()).toHaveLength(1)
    const [tmpDest, contents] = credentialWrites()[0] as unknown as [string, string]
    expect(contents).toBe(oauthJson)
    expect(tmpDest.startsWith(`${home}/`)).toBe(true)
    expect(mockFs.rename).toHaveBeenCalledWith(tmpDest, `${home}/.credentials.json`)
  })

  it('writes the credential on a REUSED container too, not only when one is started', async () => {
    // The home outlives the run, and the next run in this boundary may carry a
    // different credential — a subscription run arriving at a container an
    // API-key run created would otherwise find no OAuth document at all.
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()
    const oauthJson = JSON.stringify({ claudeAiOauth: { expiresAt: Date.now() + 60 * 60_000 } })

    await mgr.ensureRunning(ALPHA_RW, ctx({ credential: { kind: 'apiKey', provider: 'anthropic', apiKey: API_KEY } }), EMPTY_MOUNTS)
    expect(credentialWrites()).toHaveLength(0)

    await mgr.ensureRunning(
      ALPHA_RW,
      ctx({ sessionId: 'sess-2', credential: { kind: 'subscription', provider: 'anthropic', oauthJson, grantId: 'grant-1', loginId: 'login-1' } }),
      EMPTY_MOUNTS,
    )

    expect(credentialWrites()).toHaveLength(1)
    // And it really was the same container — this is a reuse, not a restart.
    expect(mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run').length).toBe(1)
  })

  it('does not overwrite a token the container refreshed in place — freshest wins', async () => {
    // The home's own copy is strictly fresher than the document hq dispatched
    // (both still valid) — it must survive, or the refresh is thrown away
    // before it can be reported back to hq.
    mockFs.readFile.mockImplementation((async (filePath: string) => {
      if (filePath === `${ALPHA_CLAUDE}/.credentials.json`) {
        return JSON.stringify({ claudeAiOauth: { accessToken: 'at', refreshToken: 'rt', expiresAt: Date.now() + 60 * 60_000 } })
      }
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    }) as any)
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({
      credential: { kind: 'subscription', provider: 'anthropic', oauthJson: JSON.stringify({ claudeAiOauth: { expiresAt: Date.now() + 30 * 60_000 } }), grantId: 'grant-1', loginId: 'login-1' },
    }), EMPTY_MOUNTS)

    expect(credentialWrites()).toHaveLength(0)
  })

  it("binds the boundary's folder once, at the same id path, and no folder inside it on its own", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, boundaryMounts('projects/proj-alpha', 'rw', ['files', 'knowledge', 'workspaces/ws-1', 'tasks']))

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    const storageBinds = runArgs.filter((a, i) => runArgs[i - 1] === '-v' && a.startsWith(`${SITE_ROOT}/projects/`))
    expect(storageBinds).toEqual([`${SITE_ROOT}/projects/proj-alpha:/projects/proj-alpha:rw`])
    expect(runArgs.join(' ')).not.toContain(':/cwd')
  })

  it("binds a person's own storage whole, at its id path", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ADA_RW, NO_CTX, boundaryMounts('users/user-ada', 'rw', ['files', 'workspaces/ws-9']))

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain(`${SITE_ROOT}/users/user-ada:/users/user-ada:rw`)
    expect(runArgs.join(' ')).not.toContain('/users/user-ada/workspaces/ws-9:')
  })
})
