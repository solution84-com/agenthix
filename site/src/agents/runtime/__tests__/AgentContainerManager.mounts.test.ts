/**
 * What a container binds: nothing about a person, nothing an agent owns, and the
 * boundary's folder in the run's location mode.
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
  mockExecFile, mockFs, SITE_ROOT, ALPHA_HOME, ALPHA_CLAUDE, EMPTY_MOUNTS, boundaryMounts, ALPHA_RW, ALPHA_RO,
  ALPHA_RW_NAME, NO_CTX, ctx, mockDockerFirstStart, mockDockerWithRunningToggle, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

describe('nothing about a person is ever mounted', () => {
  // ADR-0058 replaced the /memory bind: what an agent knows about a person is
  // held by hq and arrives as text in the run's dispatch context. This is the
  // container-layer half of that — a bind is the one thing a prompt change
  // cannot remove, so it is asserted here rather than only in the prompt tests.
  it('starts no container with a /memory bind, even handed a memory-shaped member', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    // Cast, not a typed literal. Once AgentMounts loses its `memory` member a
    // typed fixture cannot carry one — and a fixture that cannot carry one
    // proves nothing about the manager. This hands the manager exactly what
    // containerPrep.ts used to hand it and asserts it produces no bind from it.
    const mounts = {
      ...boundaryMounts('projects/proj-alpha'),
      memory: { hostDir: `${SITE_ROOT}/agents/coder/users/user-1` },
    } as unknown as AgentMounts
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    // `--memory` is the container's RAM limit, an unrelated flag of the same
    // name — matched on the bind's shape so this cannot pass by accident.
    expect(runArgs.join(' ')).not.toContain(':/memory')
    expect(runArgs.join(' ')).not.toContain('/users/')
    // The boundary bind still works: this proves the mount path ran at all,
    // rather than the whole call having failed before it built any binds.
    expect(runArgs).toContain(`${SITE_ROOT}/projects/proj-alpha:/projects/proj-alpha:rw`)
  })

  it('a container already running, with no cached signature, is recreated rather than reused', async () => {
    // Guards the property the retired memory-signature-regression cases used to
    // pin, now that AgentMounts has no removable field left to regress on: a
    // container already running when this process starts — the exact shape of
    // one left over from before a mount-shape change, such as this one's own
    // removal of the /memory bind — has no entry in the fresh in-memory
    // containerStates map. `state.mountSig` is then undefined, which can never
    // equal a real signature string, so `ensureRunning` must fall through to
    // rm + run rather than treating "already running" alone as reusable. This
    // is the mechanism that stops a pre-change container's stale bind
    // surviving into a run that never asked for it.
    const mgr = new AgentContainerManager()
    mockExecFile.mockImplementation(((_cmd: any, args: any, cb: any) => {
      if (args?.[0] === 'inspect') cb(null, 'true\n', '')  // reports running from the very first check
      else cb(null, '', '')  // rm / run / exec
    }) as any)

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    const rmCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'rm')
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(rmCalls.length).toBeGreaterThanOrEqual(1)
    expect(runCalls.length).toBe(1)
  })

  it('takes no memory member on AgentMounts any more', () => {
    // ADR-0058 removed `memory` from AgentMounts — this is the only place that
    // removal is visible at all, since vitest strips types and no runtime
    // assertion can see a member that no longer exists. The directive must sit
    // directly above the object literal: with a comment line between them,
    // `npx tsc --noEmit` reports it unused instead of catching a reintroduced
    // `memory` member.
    // @ts-expect-error
    const withMemory: AgentMounts = { boundary: { hostDir: '/site/projects/proj-alpha', containerDir: '/projects/proj-alpha' }, folders: [], locationMode: 'rw', memory: { hostDir: '/anything' } }
    expect(withMemory.folders).toEqual([])
  })

  it('takes no workspace member on AgentMounts either', () => {
    // The agent's own working directory used to reach the container as two
    // positional arguments to ensureRunning rather than as part of the mount
    // set. Now that it is gone, the same compile-time pin the memory removal
    // used keeps it from coming back the other way — as a member of the type
    // that describes what a run may reach. The directive must sit directly
    // above the object literal, or `npx tsc --noEmit` reports it unused
    // instead of catching a reintroduced member.
    // @ts-expect-error
    const withWorkspace: AgentMounts = { boundary: { hostDir: '/site/projects/proj-alpha', containerDir: '/projects/proj-alpha' }, folders: [], locationMode: 'rw', workspace: { hostDir: '/anything' } }
    expect(withWorkspace.folders).toEqual([])
  })
})

/**
 * A run reaches its own storage boundary and nothing else. The agent's own
 * working directory was the last agent-scoped bind apart from its Claude
 * credential home; both are gone, and the Claude home a container gets belongs
 * to the boundary that container is named for (spec §6.1, §6.3). These pin
 * that nothing agent-keyed is mounted or created at all.
 */
describe('nothing an agent owns reaches the container', () => {
  /** Every `-v` bind's host side, in the order docker run received them. */
  function bindSources(runArgs: string[]): string[] {
    return runArgs.filter((_, i) => runArgs[i - 1] === '-v').map(bind => bind.split(':')[0])
  }

  it('mounts no agent-scoped directory at all, and binds the boundary\'s home instead', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({ handle: 'coder' }), boundaryMounts('projects/proj-alpha'))

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    const sources = bindSources(runArgs)
    expect(sources.filter(s => s.startsWith(`${SITE_ROOT}/agents/`))).toEqual([])
    expect(sources.some(s => s.includes('coder'))).toBe(false)
    expect(sources).toContain(ALPHA_HOME)
    // Positive control: the boundary's own storage bind was built, so this
    // cannot pass by the argv having been assembled without any binds at all.
    expect(sources).toContain(`${SITE_ROOT}/projects/proj-alpha`)
  })

  it('binds the Claude home unqualified, whatever mode the storage is in', async () => {
    // The mode qualifies the owner's storage. The Claude home is not the
    // owner's storage and carries no mode of its own.
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    const mounts: AgentMounts = boundaryMounts('projects/proj-alpha', 'ro')
    await mgr.ensureRunning(ALPHA_RO, NO_CTX, mounts)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain(`${ALPHA_HOME}:/home/appuser`)
    expect(runArgs).toContain(`${SITE_ROOT}/projects/proj-alpha:/projects/proj-alpha:ro`)
  })

  it("keeps a boundary's container for a second agent rather than recreating it", async () => {
    // A container is named for its storage boundary, which two agents working
    // in one project share, so the name alone cannot tell them apart — and
    // nothing bound into it may tell them apart either. The credential home
    // was the one bind that did: the second agent's run failed the signature
    // comparison, recreated the container, waited for the first run to drain
    // and refused if it did not finish in the drain window. Keyed by boundary,
    // both agents' runs produce one signature and share one container.
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    await mgr.ensureRunning(ALPHA_RW, ctx({ handle: 'coder' }), EMPTY_MOUNTS)
    await mgr.ensureRunning(ALPHA_RW, ctx({ handle: 'scout', sessionId: 'sess-2' }), EMPTY_MOUNTS)

    const runArgvs = mockExecFile.mock.calls
      .filter(c => (c[1] as string[])[0] === 'run')
      .map(c => c[1] as string[])
    expect(runArgvs).toHaveLength(1)
    expect(runArgvs[0]).toContain(`${ALPHA_HOME}:/home/appuser`)
    expect(runArgvs[0][runArgvs[0].indexOf('--name') + 1]).toBe(ALPHA_RW_NAME)
  })

  it('shares one container for two agents with different workspace settings', async () => {
    // The eviction test next door uses an empty mount set, which cannot show
    // that the home stopped being the discriminator with a real bind in place.
    // This is that case — and, since the container binds the whole boundary
    // (ADR-0079), a workspace's settings no longer change what is bound: two
    // agents whose runs are guarded differently still share one container.
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    await mgr.ensureRunning(ALPHA_RW, ctx({ handle: 'coder' }), boundaryMounts('projects/proj-alpha', 'rw', ['files', 'workspaces/ws-1']))
    await mgr.ensureRunning(ALPHA_RW, ctx({ handle: 'scout', sessionId: 'sess-2' }), boundaryMounts('projects/proj-alpha', 'rw', ['files']))

    expect(mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run').length).toBe(1)
    expect(mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'rm').length).toBe(1)  // the first start's own pre-clean, and no more
  })

  it("creates nothing under an agent's directory, and one home under the boundary's", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, ctx({ handle: 'coder' }), boundaryMounts('projects/proj-alpha'))

    const created = [...new Set(mockFs.mkdir.mock.calls.map(c => String(c[0])))]
    expect(created.filter(p => p.includes('/agents/'))).toEqual([])
    expect(created).toContain(ALPHA_CLAUDE)
    // Positive control, same reason as above: the location pre-create still ran.
    expect(created).toContain(`${SITE_ROOT}/projects/proj-alpha/files`)
  })
})

describe('read-only location mounts @SC-334 @SC-335', () => {
  it("locationMode ro binds the boundary's folder :ro", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    const mounts: AgentMounts = boundaryMounts('projects/proj-alpha', 'ro', ['files', 'knowledge'])
    await mgr.ensureRunning(ALPHA_RO, NO_CTX, mounts)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain(`${SITE_ROOT}/projects/proj-alpha:/projects/proj-alpha:ro`)
    expect(runArgs.join(' ')).not.toContain(':/projects/proj-alpha:rw')
  })

  it("locationMode rw binds the boundary's folder :rw (default)", async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    const mounts: AgentMounts = boundaryMounts('projects/proj-alpha')
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, mounts)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain(`${SITE_ROOT}/projects/proj-alpha:/projects/proj-alpha:rw`)
  })

  it('the mode participates in the reuse signature as well as the key', async () => {
    // The mode is in the key, so an rw→ro flip already lands on a different
    // container name. It stays in the signature too: a container adopted
    // without a cached signature, or one whose name was reused, must never be
    // reused across a mode it was not started with — a plain `:rw` → `:ro`
    // string change alone does not change a container that is already running.
    const mgr = new AgentContainerManager()
    mockDockerWithRunningToggle()

    const mountsRw: AgentMounts = boundaryMounts('projects/proj-alpha')
    const mountsRo: AgentMounts = boundaryMounts('projects/proj-alpha', 'ro')

    // Same KEY deliberately — this isolates the signature's own contribution
    // from the key's, which the "at most two containers" test covers.
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, mountsRw)
    mockExecFile.mockClear()
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, mountsRo)

    const rmCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'rm')
    const runCalls = mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run')
    expect(rmCalls.length).toBeGreaterThanOrEqual(1)
    expect(runCalls.length).toBe(1)
    expect(runCalls[0][1] as string[]).toContain(`${SITE_ROOT}/projects/proj-alpha:/projects/proj-alpha:ro`)
  })
})
