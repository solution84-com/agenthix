import { describe, expect, it } from 'vitest'
import type { ClusterApi } from '../api'
import { machinesNow, withMachines } from '../siteMachines'

const at = (...addresses: [string, string][]) => ({ status: { addresses: addresses.map(([type, address]) => ({ type, address })) } })
const api = (items: object[]) => ({ call: () => Promise.resolve({ items }) }) as unknown as ClusterApi

describe("the Site's machines, as its cluster has them now", () => {
  it('counts one that joined since the Site started, by each address it has', async () => {
    const nodes = [at(['InternalIP', '192.0.2.1'], ['Hostname', 'agenthix-1']), at(['InternalIP', '192.0.2.2'], ['ExternalIP', '203.0.113.7'], ['InternalIP', 'fd00::2'])]
    expect((await withMachines(api(nodes), { machines: ['192.0.2.1'] })).machines).toEqual(['192.0.2.1', '192.0.2.2', '203.0.113.7'])
  })
  it('starts nothing when the cluster does not say', async () => {
    await expect(withMachines({ call: () => Promise.reject(new Error('no answer')) } as unknown as ClusterApi, { machines: [] })).rejects.toThrow('no answer')
  })
  it('names each with the address it calls pods from, and none where the cluster gave it no part of them', async () => {
    const nodes = [{ metadata: { name: 'one' }, spec: { podCIDR: '10.42.0.0/24' } }, { metadata: { name: 'two' }, spec: {} }]
    expect([...await machinesNow(api(nodes))]).toEqual([['one', '10.42.0.0'], ['two', null]])
  })
})
