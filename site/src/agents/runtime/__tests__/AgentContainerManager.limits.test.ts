/**
 * The resource limits a container is started with, and the defaults an unusable
 * override falls back to.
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
  mockExecFile, EMPTY_MOUNTS, ALPHA_RW, NO_CTX, mockDockerFirstStart, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

describe('resource limits @SC-328', () => {
  // ADR-0074/0075: a container belongs to one runner in one boundary, and that
  // runner's runs execute in it at the same time — so the defaults are sized
  // for several harness processes at once (containerLimits.ts says why).
  it('applies memory and pids limits from env with defaults', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs[runArgs.indexOf('--memory') + 1]).toBe('8g')
    expect(runArgs[runArgs.indexOf('--pids-limit') + 1]).toBe('4096')
  })

  it('sets a cpu limit', async () => {
    // There was none at all: one runaway build in one boundary's container
    // could take the host's cores from every other boundary and from the site
    // process itself.
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs).toContain('--cpus')
    expect(runArgs[runArgs.indexOf('--cpus') + 1]).toBe('2')
  })

  it('honours the memory, pids and cpu overrides', async () => {
    process.env.AGENT_CONTAINER_MEMORY = '12g'
    process.env.AGENT_CONTAINER_PIDS_LIMIT = '2048'
    process.env.AGENT_CONTAINER_CPUS = '4'
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs[runArgs.indexOf('--memory') + 1]).toBe('12g')
    expect(runArgs[runArgs.indexOf('--pids-limit') + 1]).toBe('2048')
    expect(runArgs[runArgs.indexOf('--cpus') + 1]).toBe('4')
  })

  it('uses --restart no so idle-stopped containers stay down', async () => {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()

    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)

    const runArgs = mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
    expect(runArgs[runArgs.indexOf('--restart') + 1]).toBe('no')
  })
})

/**
 * An override that is not a usable value must fall back to the default rather
 * than reach docker. `??` yields only on null or undefined, so an empty variable
 * — what compose interpolates for an unset value, and what a bare
 * `AGENT_CONTAINER_CPUS=` line produces — would otherwise be handed to docker,
 * which refuses it and fails every agent run on the site until someone finds the
 * line. The site's env example already states this rule for a numeric knob.
 */
describe('an unusable limit override', () => {
  async function runArgs(): Promise<string[]> {
    const mgr = new AgentContainerManager()
    mockDockerFirstStart()
    await mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
    return mockExecFile.mock.calls.find(c => (c[1] as string[])[0] === 'run')?.[1] as string[]
  }

  it('falls back to the defaults when all three are empty', async () => {
    process.env.AGENT_CONTAINER_MEMORY = ''
    process.env.AGENT_CONTAINER_PIDS_LIMIT = ''
    process.env.AGENT_CONTAINER_CPUS = ''

    const args = await runArgs()
    expect(args[args.indexOf('--memory') + 1]).toBe('8g')
    expect(args[args.indexOf('--pids-limit') + 1]).toBe('4096')
    expect(args[args.indexOf('--cpus') + 1]).toBe('2')
  })

  it('falls back on a non-numeric or non-positive value', async () => {
    process.env.AGENT_CONTAINER_MEMORY = 'plenty'
    process.env.AGENT_CONTAINER_PIDS_LIMIT = '0'
    process.env.AGENT_CONTAINER_CPUS = '-1'

    const args = await runArgs()
    expect(args[args.indexOf('--memory') + 1]).toBe('8g')
    expect(args[args.indexOf('--pids-limit') + 1]).toBe('4096')
    expect(args[args.indexOf('--cpus') + 1]).toBe('2')
  })

  it('falls back on a pids limit that is not a whole number', async () => {
    process.env.AGENT_CONTAINER_PIDS_LIMIT = '1024.5'

    const args = await runArgs()
    expect(args[args.indexOf('--pids-limit') + 1]).toBe('4096')
  })

  it('keeps a fractional cpu override, which docker accepts', async () => {
    process.env.AGENT_CONTAINER_CPUS = '1.5'

    const args = await runArgs()
    expect(args[args.indexOf('--cpus') + 1]).toBe('1.5')
  })

  it('keeps a memory override in any docker size unit', async () => {
    process.env.AGENT_CONTAINER_MEMORY = '512m'

    const args = await runArgs()
    expect(args[args.indexOf('--memory') + 1]).toBe('512m')
  })
})
