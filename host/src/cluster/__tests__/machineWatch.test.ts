import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { installationOf, recordCluster, type ClusterMachine } from '../../state/installation'
import { lookAtMachine, machineReport } from '../machineWatch'
import type { Machine } from '../machine'

vi.mock('../downloads', () => ({ download: () => Promise.resolve() }))
vi.mock('../../protections/protections', () => ({ clusterRecorded: () => Promise.resolve(null) }))

let m: FakeMachine
afterEach(() => m.cleanup())

/** A machine in a cluster at 192.168.1.20, that now has `address`. */
function at(address: string, over: Partial<ClusterMachine> = {}, installs: () => Promise<string> = () => Promise.resolve('')) {
  m = fakeMachine()
  const ran: string[] = []
  const script = (text: string, args: readonly string[] = []) => {
    if (text.includes('uname -m')) return Promise.resolve(`kernel=6.12.1\nprocessor=x86_64\naddress=${address}\nsystemd=yes\nk3s=ours\nkvm=yes\n`)
    ran.push(args.join(' '))
    return installs()
  }
  m.ctx.machineItself = { script } as unknown as Machine
  recordCluster(m.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20', ...over })
  return ran
}
const address = () => installationOf(m.ctx.state).cluster?.address

describe('a look at the machine itself @SC-2628', () => {
  it('says whether it can run virtual machines, and changes nothing while its address is its own', async () => {
    const ran = at('192.168.1.20')
    await lookAtMachine(m.ctx)
    expect(machineReport(m.ctx)).toEqual({ hardwareVirtualisation: true })
    expect(ran).toEqual([])
  })

  it("moves a Site of one machine to the machine's new address", async () => {
    const ran = at('192.168.1.77')
    await lookAtMachine(m.ctx)
    expect(address()).toBe('192.168.1.77')
    expect(ran[0]).toContain('--node-ip=192.168.1.77')
    expect(machineReport(m.ctx).problem).toBeUndefined()
  })

  it.each<[string, Partial<ClusterMachine>]>([
    ['the first of several', { others: [{ machine: 'agenthix-2', address: '192.168.1.21', fingerprint: 'a'.repeat(64), membershipId: 'a'.repeat(8) }] }],
    ['a further one', { joined: { server: '192.168.1.19', machines: ['192.168.1.19', '192.168.1.20'], root: '/srv/site/data', membershipId: 'member-2' } }],
  ])('says what to do on %s, and changes nothing', async (_, over) => {
    const ran = at('192.168.1.77', over)
    await lookAtMachine(m.ctx)
    expect(machineReport(m.ctx).problem).toMatch(/was 192\.168\.1\.20 .* is now 192\.168\.1\.77.*keep it fixed/)
    expect([address(), ran]).toEqual(['192.168.1.20', []])
  })

  it('takes a network that is down for no new address', async () => {
    const ran = at('')
    await lookAtMachine(m.ctx)
    expect([address(), ran, machineReport(m.ctx).problem]).toEqual(['192.168.1.20', [], undefined])
  })

  it('tries again when K3s could not follow, and says so meanwhile', async () => {
    at('192.168.1.77', {}, () => Promise.reject(new Error('no room')))
    await lookAtMachine(m.ctx)
    expect(machineReport(m.ctx).problem).toMatch(/could not follow it: no room/)
    expect(address()).toBe('192.168.1.20')
  })
})
