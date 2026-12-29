import { describe, it, expect, beforeEach, vi } from 'vitest'
import { onceArgs } from '../containers/dockerOnceArgs'
import { dockerContainers } from '../containers/docker'
import { processAnswering } from '../containers/__tests__/fakeProcess'
import { checkLandlockAtStartup, requireLandlock, resetLandlockCheckForTests } from '../landlockCheck'

beforeEach(() => resetLandlockCheckForTests())

const answering = (stdout: string) => vi.fn(async (_args: string[], _timeoutMs?: number) => ({ stdout, stderr: '' }))

/** The check at startup, with `docker` answering every command it gives. */
const checkAtStartup = (docker: (args: string[], timeoutMs: number) => Promise<{ stdout: string; stderr: string }>) =>
  checkLandlockAtStartup(dockerContainers((args, timeoutMs = 0) => docker(args, timeoutMs)), ask => processAnswering(docker(onceArgs(ask).args, 0)))

describe('the Landlock check', () => {
  it('lets commands run on ABI 6 and later, asking the launcher in the container once', async () => {
    const docker = answering('8\n')
    await requireLandlock('agent-1', dockerContainers(docker))
    await requireLandlock('agent-2', dockerContainers(docker))
    expect(docker).toHaveBeenCalledTimes(1)
    expect(docker.mock.calls[0][0]).toEqual(['exec', 'agent-1', '/usr/local/lib/agenthix/bin/agenthix-contain', '--abi'])
  })

  it('refuses below ABI 6, and with no Landlock at all', async () => {
    await expect(requireLandlock('agent-1', dockerContainers(answering('5')))).rejects.toThrow(/Landlock ABI 5; 6 or later is needed/)
    resetLandlockCheckForTests()
    await expect(requireLandlock('agent-1', dockerContainers(answering('0')))).rejects.toThrow(/Landlock ABI 0/)
  })

  it('refuses when it cannot tell, rather than assuming', async () => {
    await expect(requireLandlock('agent-1', dockerContainers(answering('oops')))).rejects.toThrow(/gave no Landlock ABI/)
    await expect(requireLandlock('agent-1', dockerContainers(vi.fn(async () => { throw new Error('daemon down') })))).rejects.toThrow(/daemon down/)
  })

  it('asks at startup from a throwaway container with no network, and remembers the answer', async () => {
    const docker = answering('6')
    await checkAtStartup(docker)
    const run = docker.mock.calls.find(c => c[0][0] === 'run')![0]
    expect(run).toEqual(['run', '--rm', '--name', 'agenthix-dev-landlock-check', '--network', 'none', 'agenthix-agent', '/usr/local/lib/agenthix/bin/agenthix-contain', '--abi'])
    const later = answering('0')
    await requireLandlock('agent-1', dockerContainers(later))
    expect(later).not.toHaveBeenCalled()
  })

  it('never throws at startup, and asks again later when startup could not', async () => {
    await expect(checkAtStartup(vi.fn(async () => { throw new Error('no image') }))).resolves.toBeUndefined()
    const later = answering('7')
    await requireLandlock('agent-1', dockerContainers(later))
    expect(later).toHaveBeenCalledTimes(1)
  })

  it('removes its container by name before it asks and after a failed ask, so none is left behind', async () => {
    const docker = vi.fn(async (args: string[], _timeoutMs: number) => {
      if (args[0] === 'run') throw new Error('docker run did not finish within 30s')
      return { stdout: '', stderr: '' }
    })
    await checkAtStartup(docker)
    expect(docker.mock.calls.map(c => c[0].slice(0, 3).join(' '))).toEqual([
      'rm -f agenthix-dev-landlock-check',
      'run --rm --name',
      'rm -f agenthix-dev-landlock-check',
    ])
  })

  it('remembers a kernel that is too old, and refuses every later command', async () => {
    await checkAtStartup(answering('4'))
    await expect(requireLandlock('agent-1', dockerContainers(answering('8')))).rejects.toThrow(/ABI 4/)
  })
})
