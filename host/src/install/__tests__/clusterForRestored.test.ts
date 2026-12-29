import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Machine } from '../../cluster/machine'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { installationOf, recordCluster } from '../../state/installation'
import { clusterForRestored } from '../cluster'

const installed = vi.hoisted(() => [] as string[])
vi.mock('../../cluster/installCluster', async original => ({
  ...await original<object>(),
  chooseClusterMachine: async (_m: unknown, namespace: string) => ({ machine: `${namespace}-1`, address: '192.168.1.20' }),
  installK3s: async () => { installed.push('k3s') },
  installSigningCheck: async () => { installed.push('signing check') },
}))
vi.mock('../../cluster/ownImage', () => ({ ownImage: async () => 'host@sha256:1' }))
vi.mock('../../protections/protections', () => ({ clusterRecorded: async () => null }))

let m: FakeMachine
let here = { facts: '', guests: '' }
beforeEach(() => {
  installed.length = 0
  here = { facts: '', guests: '' }
  m = fakeMachine()
  Object.assign(m.ctx, { machineItself: { script: (text: string) => Promise.resolve(text.includes('guest=') ? here.guests : here.facts) } as unknown as Machine })
})
afterEach(() => m.cleanup())
const ask = async (version: string) => clusterForRestored(m.ctx, version, (await m.ctx.machinePaths())!)

describe('a site that comes back from a backup on a machine that has none', () => {
  it('is given its cluster first, as an install gives it one', async () => {
    await ask('0.3.0')
    expect(installed).toContain('k3s')
    expect(installationOf(m.ctx.state).cluster).toMatchObject({ machine: 'agenthix-1' })
  })

  it('comes back in Docker when its version runs nowhere else', async () => {
    await ask('0.2.1')
    expect(installed).toEqual([])
    expect(installationOf(m.ctx.state).cluster).toBeUndefined()
  })

  it('is refused where it could not run: an older version in a cluster, and any on a machine of another Site', async () => {
    recordCluster(m.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20' })
    await expect(ask('0.2.1')).rejects.toThrow('Restore it on another machine')
    recordCluster(m.ctx.state, { machine: 'agenthix-2', address: '192.168.1.21', joined: { server: '192.168.1.20', machines: ['192.168.1.20', '192.168.1.21'], root: '/x', membershipId: 'member-2' } })
    await expect(ask('0.3.0')).rejects.toThrow('still has what an earlier Site put on it')
  })

  it('is refused where K3s runs as on a further machine and no record says why, and where a Computer runs @SC-2615', async () => {
    here = { facts: 'k3s=ours\nagent=yes\n', guests: 'guest=agenthix-computer-c1\n' }
    await expect(ask('0.3.0')).rejects.toThrow('A Computer still runs there')
    here = { facts: '', guests: 'guest=agenthix-computer-c1\n' }
    await expect(ask('0.3.0')).rejects.toThrow('A Computer still runs there')
    expect(installed).toEqual([])
    // What it was as a first machine, it goes on with.
    here = { facts: 'k3s=ours\n', guests: 'guest=agenthix-computer-c1\n' }
    await ask('0.3.0')
    expect(installed).toContain('k3s')
  })
})
