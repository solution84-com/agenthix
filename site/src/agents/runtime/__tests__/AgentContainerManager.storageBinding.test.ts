/**
 * A container belongs to one storage location: which runs share it, when it is
 * recreated, and what the end of a run leaves in it.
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
import type { AgentMounts } from '../containerTypes'
import {
  mockExecFile, EMPTY_MOUNTS, RO_MOUNTS, boundaryMounts, ALPHA_RW, ALPHA_RO, BETA_RW, ADA_RW, ALPHA_RW_NAME,
  ALPHA_RO_NAME, BETA_RW_NAME, ADA_RW_NAME, NO_CTX, ctx, callbackOf, mockDockerWithRunningToggle, subcommands,
  runArgvFor, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

// ── ADR-0057: the container belongs to one storage location ──────────────────

describe('a container is bound to one storage location @SC-325', () => {
  it('two sessions of one person in one project share a container', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const first = await mgr.ensureRunning(
      ALPHA_RW, ctx({ sessionId: 'sess-a', invokerUserId: 'user-ada' }),
      EMPTY_MOUNTS,
    )
    const second = await mgr.ensureRunning(
      ALPHA_RW, ctx({ sessionId: 'sess-b', invokerUserId: 'user-ada' }),
      EMPTY_MOUNTS,
    )

    expect(first).toBe(ALPHA_RW_NAME)
    expect(second).toBe(ALPHA_RW_NAME)
    // One container, started once — the second session joined it rather than
    // getting a second container with identical protection.
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(1)
  })

  it('a run for another owner gets a different container', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const alphaMounts: AgentMounts = boundaryMounts('projects/proj-alpha')
    const betaMounts: AgentMounts = boundaryMounts('projects/proj-beta')

    const alpha = await mgr.ensureRunning(ALPHA_RW, NO_CTX, alphaMounts)
    const beta = await mgr.ensureRunning(BETA_RW, NO_CTX, betaMounts)
    const ada = await mgr.ensureRunning(ADA_RW, NO_CTX, EMPTY_MOUNTS)

    expect(alpha).toBe(ALPHA_RW_NAME)
    expect(beta).toBe(BETA_RW_NAME)
    expect(ada).toBe(ADA_RW_NAME)
    expect(new Set([alpha, beta, ada]).size).toBe(3)

    // Neither container can reach the other owner's storage.
    expect(runArgvFor(ALPHA_RW_NAME)!.join(' ')).not.toContain('proj-beta')
    expect(runArgvFor(BETA_RW_NAME)!.join(' ')).not.toContain('proj-alpha')
  })

  it('never rebinds a container from one owner to another', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const alphaMounts: AgentMounts = boundaryMounts('projects/proj-alpha')
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, alphaMounts)
    mockExecFile.mockClear()

    // The same agent, the same session, now working for a different owner.
    const betaMounts: AgentMounts = boundaryMounts('projects/proj-beta')
    const name = await mgr.ensureRunning(BETA_RW, NO_CTX, betaMounts)

    // A second container, created from scratch — alpha's is never handed the new binds.
    expect(name).toBe(BETA_RW_NAME)
    expect(runArgvFor(BETA_RW_NAME)!.join(' ')).not.toContain('proj-alpha')
    expect(mockExecFile.mock.calls.every(c => !(c[1] as string[]).includes(ALPHA_RW_NAME))).toBe(true)
    // Nothing that could remount a live container: only the subcommands this
    // manager has ever issued — 'network' is the ADR-0066 network-ensure check.
    expect(new Set(subcommands())).toEqual(new Set(['inspect', 'rm', 'network', 'run', 'exec']))
  })

  it('holds at most two containers for one boundary, one per mode', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const names = [
      await mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-a' }), EMPTY_MOUNTS),
      await mgr.ensureRunning(ALPHA_RO, ctx({ sessionId: 'sess-b' }), RO_MOUNTS),
      await mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-c' }), EMPTY_MOUNTS),
      await mgr.ensureRunning(ALPHA_RO, ctx({ sessionId: 'sess-d' }), RO_MOUNTS),
    ]

    expect(new Set(names)).toEqual(new Set([ALPHA_RW_NAME, ALPHA_RO_NAME]))
    // Four runs, two containers: the mode is in the key because a read-write to
    // read-only flip changes no bind string, so without it the two would share one.
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(2)
  })

  it('keeps the same container across a chat turn and a task run in one project', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    // The mount set is a function of the owner, not of the run — a task run
    // adds no mount of its own, so it cannot churn the boundary's container.
    const ownerSet: AgentMounts = boundaryMounts('projects/proj-alpha', 'rw', ['files', 'knowledge', 'tasks'])

    const chat = await mgr.ensureRunning(
      ALPHA_RW, ctx({ sessionId: 'sess-chat', invokerUserId: 'user-ada' }),
      ownerSet,
    )
    const task = await mgr.ensureRunning(
      ALPHA_RW, ctx({ sessionId: 'sess-task', taskId: 'task-7' }),
      ownerSet,
    )

    expect(chat).toBe(task)
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(runCalls.length).toBe(1)
  })
})

describe('recreating a container never kills someone else\'s run', () => {
  // Several runs share a runner's container (ADR-0075), so `_start`'s
  // unconditional `rm -f` must never land on one another run is mid-exec in.
  // The binds cannot differ from theirs (ADR-0079), so the only way to reach a
  // recreate with runs counted is a container that LOOKED not-running.
  const mounts: AgentMounts = boundaryMounts('projects/proj-alpha')

  it('a second run joins a live container at once, whatever folders its prompt lists', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const name = await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)
    mgr.markRunStart(name)

    await expect(
      mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-other' }), boundaryMounts('projects/proj-alpha', 'rw', ['files', 'workspaces/ws-new'])),
    ).resolves.toBe(name)
    expect(mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run').length).toBe(1)
    expect(mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'rm').length).toBe(1)  // the first start's own pre-clean
  })

  it('keeps a container with runs in it when one inspect fails, rather than removing it under them', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()
    const name = await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)
    mgr.markRunStart(name)

    // The next inspect fails once, as a busy daemon's can; the one after answers.
    const inner = mockExecFile.getMockImplementation()!
    let failedOnce = false
    mockExecFile.mockImplementation(((cmd: string, args: string[], a3: unknown, a4?: unknown) => {
      if (args[0] === 'inspect' && !failedOnce) {
        failedOnce = true
        return callbackOf(a3, a4)(new Error('daemon busy'), '', '')
      }
      return (inner as Function)(cmd, args, a3, a4)
    }) as never)
    mockExecFile.mockClear()

    await expect(mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-other' }), mounts)).resolves.toBe(name)
    expect(subcommands().filter(s => s === 'rm')).toEqual([])
    expect(subcommands().filter(s => s === 'run')).toEqual([])
  })

  it('replaces a container that is really gone, without waiting for runs that died with it', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()
    const name = await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)
    mgr.markRunStart(name)

    mockExecFile.mockImplementation(((_cmd: string, args: string[], a3: unknown, a4?: unknown) =>
      args[0] === 'inspect'
        ? callbackOf(a3, a4)(new Error('No such container'), '', '')
        : callbackOf(a3, a4)(null, '', '')) as never)
    mockExecFile.mockClear()

    await expect(mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-other' }), mounts)).resolves.toBe(name)
    const ordered = subcommands()
    expect(ordered.indexOf('rm')).toBeLessThan(ordered.indexOf('run'))
    expect(ordered.filter(s => s === 'run').length).toBe(1)
  })
})

/**
 * adr-0083: nothing is reset when a turn ends. What a conversation started
 * belongs to it and ends with it (conversationLifecycle.ts); the container's own
 * removal when idle (adr-0049) clears everything else.
 */
describe('the end of a run in a shared container', () => {
  function mockDockerStillRunning() {
    mockExecFile.mockImplementation(((_c: any, a: any, cb: any) => {
      if (a[0] === 'inspect') cb(null, 'true\n', '')
      else cb(null, '', '')
    }) as any)
  }

  it('runs nothing in the container, and the next run reuses it', async () => {
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const name = await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
    mgr.markRunStart(name)
    mockExecFile.mockClear()
    mgr.markRunEnd(name)
    expect(subcommands()).toEqual([])

    mockDockerStillRunning()
    const again = await mgr.ensureRunning(ALPHA_RW, ctx({ sessionId: 'sess-2' }), EMPTY_MOUNTS)
    expect(again).toBe(name)
    expect(subcommands()).not.toContain('run')
  })
})
