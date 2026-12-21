/**
 * The network a storage container is started on (ADR-0066).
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
  mockExecFile, EMPTY_MOUNTS, ALPHA_RW, NO_CTX, mockDockerFirstStart, runArgvFor, resetContainerMocks,
} from './agentContainerManagerHarness'

beforeEach(resetContainerMocks)

afterEach(() => {
  vi.useRealTimers()
})

describe('the container network (ADR-0066)', () => {
  /** A plain storage-container start, reusing the fixtures the file's own
   *  first-start test uses (ALPHA_RW / NO_CTX / EMPTY_MOUNTS). */
  async function startStorageContainer(): Promise<string> {
    const mgr = new AgentContainerManager()
    return mgr.ensureRunning(ALPHA_RW, NO_CTX, EMPTY_MOUNTS)
  }

  it('starts a storage container on its own network', async () => {
    mockDockerFirstStart()
    const name = await startStorageContainer()
    const argv = runArgvFor(name)!
    expect(argv).toContain('--network')
    expect(argv[argv.indexOf('--network') + 1]).toBe(`${name}-net`)
  })

  it('lets an agent reach the machine on Linux as well as Docker Desktop', async () => {
    mockDockerFirstStart()
    const name = await startStorageContainer()
    const argv = runArgvFor(name)!
    expect(argv[argv.indexOf('--add-host') + 1]).toBe('host.docker.internal:host-gateway')
  })

  it('creates the network before the container', async () => {
    // mockDockerFirstStart only fails args[0]==='inspect' — 'network inspect'
    // (args[0]==='network') would succeed under it, meaning the network
    // "already exists" and no 'network create' would happen. This test needs
    // the network to be missing, so it fails 'network inspect' specifically.
    mockExecFile.mockImplementation(((_cmd: any, args: any, cb: any) => {
      if (args?.[0] === 'inspect') cb(new Error('No such container'), '', '')
      else if (args?.[0] === 'network' && args?.[1] === 'inspect') cb(new Error('network not found'), '', '')
      else cb(null, '', '')
    }) as any)

    await startStorageContainer()

    const seq = mockExecFile.mock.calls.map(c => (c[1] as string[]).slice(0, 2).join(' '))
    expect(seq.indexOf('network create')).toBeGreaterThanOrEqual(0)
    expect(seq.indexOf('network create')).toBeLessThan(seq.indexOf('run -d'))
  })
})
