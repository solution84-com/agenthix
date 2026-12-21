/**
 * Shared by the AgentContainerManager tests (AgentContainerManager.test.ts and
 * its siblings by subject): the container keys, mounts and contexts they start
 * runs with, the docker stand-ins, and the set-up each test starts from. Each
 * test file mocks `node:child_process` and `node:fs/promises` itself, so the
 * ones imported here are those mocks.
 */
import { vi } from 'vitest'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import type { AgentMounts, ContainerKey, ContainerContext } from '../containerTypes'

export const mockExecFile = vi.mocked(execFile)
export const mockFs = vi.mocked(fs)
/** writeFile calls that write a credential — not the one-time `~/.claude.json` seed (prepareHarnessHome) nor OpenCode's configuration `.gitignore` (openCodeConfigMounts). */
export const credentialWrites = () => mockFs.writeFile.mock.calls.filter(c => !/\/(\.claude\.json|\.gitignore)$/.test(String(c[0])))

export const IMAGE = 'agenthix-agent'
export const SITE_ROOT = '/site'
/** The project's own runs' harness home, and the Claude folder inside it. */
export const ALPHA_HOME = `${SITE_ROOT}/homes/projects/proj-alpha`
export const ALPHA_CLAUDE = `${ALPHA_HOME}/.claude`
export const ALPHA_STAGING = `${SITE_ROOT}/run-staging/projects/proj-alpha`
export const API_KEY = 'sk-test-key'
export const EMPTY_MOUNTS: AgentMounts = { boundary: { hostDir: '/site/projects/proj-alpha', containerDir: '/projects/proj-alpha' }, folders: [], locationMode: 'rw' }
export const RO_MOUNTS: AgentMounts = { boundary: { hostDir: '/site/projects/proj-alpha', containerDir: '/projects/proj-alpha' }, folders: [], locationMode: 'ro' }

/** What containerPrep hands ensureRunning for a boundary (ADR-0079): its one
 *  folder, bound whole, and the folders inside it the prompt lists. */
export function boundaryMounts(root: string, locationMode: 'rw' | 'ro' = 'rw', folders: string[] = ['files']): AgentMounts {
  return {
    boundary: { hostDir: `${SITE_ROOT}/${root}`, containerDir: `/${root}` },
    folders: folders.map(f => ({ hostDir: `${SITE_ROOT}/${root}/${f}`, containerDir: `/${root}/${f}` })),
    locationMode,
  }
}
export const SESSION_ID = 'sess-1'

// ADR-0057: the container belongs to a storage location, not to a session. The
// key is (ownerType, ownerId, mode); the agent, the session and the task are
// context and ride as labels only.
export const ALPHA_RW: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'proj-alpha', mode: 'rw', runner: { kind: 'project', projectId: 'proj-alpha' } }
export const ALPHA_RO: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'proj-alpha', mode: 'ro', runner: { kind: 'project', projectId: 'proj-alpha' } }
export const BETA_RW: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'proj-beta', mode: 'rw', runner: { kind: 'project', projectId: 'proj-beta' } }
export const ADA_RW: ContainerKey = { scope: 'storage', ownerType: 'user', ownerId: 'user-ada', mode: 'rw', runner: { kind: 'person', userId: 'user-ada' } }

export const ALPHA_RW_NAME = 'agenthix-agent-project-proj-alpha-project-rw'
export const ALPHA_RO_NAME = 'agenthix-agent-project-proj-alpha-project-ro'
export const BETA_RW_NAME = 'agenthix-agent-project-proj-beta-project-rw'
export const ADA_RW_NAME = 'agenthix-agent-user-user-ada-rw'

export const NO_CTX: ContainerContext = { handle: 'coder', runtime: 'claude-sdk', sessionId: SESSION_ID, credential: null }

/** A ContainerContext for the same agent, in another session of the same boundary. */
export function ctx(overrides: Partial<ContainerContext> = {}): ContainerContext {
  return { ...NO_CTX, ...overrides }
}

/** execFile's callback is the third argument, or the fourth when an options object precedes it (a `docker run` carrying the model API key in its environment). */
export function callbackOf(a3: any, a4?: any): (err: Error | null, stdout: string, stderr: string) => void {
  return typeof a3 === 'function' ? a3 : a4
}

/**
 * Simulates a container that doesn't exist yet: `inspect` fails (not found),
 * `exec` (credential check) succeeds, and `rm`/`run` succeed. For tests whose
 * focus is the `docker run` argv, not the running/not-running state machine.
 */
export function mockDockerFirstStart() {
  mockExecFile.mockImplementation(((_cmd: any, args: any, a3: any, a4?: any) => {
    const cb = callbackOf(a3, a4)
    if (args?.[0] === 'inspect') cb(new Error('No such container'), '', '')
    else if (args?.[0] === 'exec') cb(null, '', '')
    else cb(null, '', '')  // rm / run
  }) as any)
}

/**
 * Simulates real running-state transitions, per container name: `inspect`
 * reports not-running until that name's `run` call flips it to running (`rm`
 * does NOT flip it back — that mirrors a raced or failed removal, which a
 * mount-signature pruning test relies on). For tests exercising the
 * reuse-vs-restart decision, and for tests where two boundaries are live at
 * once and must not be confused for one another.
 */
export function mockDockerWithRunningToggle() {
  const running = new Set<string>()
  mockExecFile.mockImplementation(((_cmd: any, args: any, a3: any, a4?: any) => {
    const cb = callbackOf(a3, a4)
    if (args?.[0] === 'inspect') {
      const name = args[args.length - 1]
      cb(running.has(name) ? null : new Error('No such container'), running.has(name) ? 'true\n' : '', '')
    } else if (args?.[0] === 'run') {
      running.add(args[args.indexOf('--name') + 1])
      cb(null, '', '')
    } else cb(null, '', '')  // rm / exec
  }) as any)
}

/** Queues one `mockImplementationOnce` per entry — for tests asserting exact per-call argv/order. */
export function mockDockerSequence(...responses: Array<{ err?: any; stdout?: string }>) {
  for (const { err, stdout } of responses) {
    mockExecFile.mockImplementationOnce(((_cmd: any, _args: any, a3: any, a4?: any) => callbackOf(a3, a4)(err ?? null, stdout ?? '', '')) as any)
  }
}

/** The docker subcommands issued, in order — so a test can assert what a change of
 *  owner or mount set actually did (destroy + create, never a live remount). */
export function subcommands(): string[] {
  return mockExecFile.mock.calls.map(c => (c[1] as string[])[0])
}

export function runArgvFor(name: string): string[] | undefined {
  const call = mockExecFile.mock.calls.find(c => {
    const args = c[1] as string[]
    return args[0] === 'run' && args.includes(name)
  })
  return call?.[1] as string[] | undefined
}

/** The state every AgentContainerManager test starts from (each file's top-level beforeEach). */
export function resetContainerMocks(): void {
vi.clearAllMocks()
process.env.AGENT_CONTAINER_ISOLATION = IMAGE
process.env.SITE_ROOT = SITE_ROOT
process.env.HOST_NAMESPACE = 'agenthix'
// Every container knob one test or another sets. Kept identical to
// containerLifecycle.test.ts's own block: two copies that drift leave a value
// set for whichever file runs next.
delete process.env.AGENT_CONTAINER_MEMORY
delete process.env.AGENT_CONTAINER_PIDS_LIMIT
delete process.env.AGENT_CONTAINER_CPUS
delete process.env.AGENT_CONTAINER_ENDRUN_SECONDS
// Default (NO_CTX.credential === null): no API key — credential check runs (OAuth flow)
mockFs.access.mockResolvedValue(undefined)
// clearAllMocks() clears call history but not a factory's mockRejectedValue —
// still, re-assert explicitly (matches the mockFs.access line above) so this
// doesn't depend on that Vitest behavior surviving a version bump.
mockFs.readFile.mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
}
