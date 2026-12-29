import { DISK_ANNOTATION } from '@agenthix/core'
import { describe, expect, it } from 'vitest'
import type { ClusterApi } from '../api'
import { amount, machinesWithRoom } from '../overflow'

const MIB = 2 ** 20
type Options = { memory?: number; free?: number | null; conditions?: string[]; taints?: { effect: string }[]; unschedulable?: boolean; cpu?: string }
/** A machine of 4 GiB, with half of its disk free. */
const machine = (name: string, { memory = 4096, free = 50, conditions = ['Ready'], taints, unschedulable, cpu = '2' }: Options = {}) => ({
  metadata: { name, annotations: free === null ? {} : { [DISK_ANNOTATION]: JSON.stringify({ freeBytes: free, totalBytes: 100 }) } },
  spec: { taints, unschedulable },
  status: { allocatable: { cpu, memory: `${memory * 1024}Ki` }, conditions: conditions.map(type => ({ type, status: 'True' })) },
})
const asking = (mib: number, on?: string, cpu = '50m') => ({ spec: { nodeName: on, containers: [{ resources: { requests: { memory: String(mib * MIB), cpu } } }] } })
const go = (machines: object[], pods: object[] = []) => machinesWithRoom(
  { call: (_: string, path: string) => Promise.resolve({ items: path.startsWith('/api/v1/nodes') ? machines : pods }) } as unknown as ClusterApi, 'home', asking(512))

describe('the machines a run may go to when its home has no room @SC-2633', () => {
  const home = machine('home')
  it('are the others, never home', async () => expect(await go([home, machine('two'), machine('three')])).toEqual(['two', 'three']))

  it('are those with a quarter of their memory still free once it is there', async () => {
    // 4096 - 512 for this run - 1024 kept free.
    expect(await go([home, machine('two'), machine('three')], [asking(2560, 'two'), asking(2561, 'three'), asking(4000, 'home'), asking(4000)])).toEqual(['two'])
  })
  it('keep free at least what one more run asks for', async () => {
    expect(await go([home, machine('small', { memory: 1024 }), machine('smaller', { memory: 1023 })])).toEqual(['small'])
  })
  it('have the processor it asks for', async () => expect(await go([home, machine('two')], [asking(1, 'two', '1951m')])).toEqual([]))
  it('have a fifth of their disk free, and have said so', async () => {
    expect(await go([home, machine('two', { free: 20 }), machine('three', { free: 19 }), machine('silent', { free: null })])).toEqual(['two'])
  })
  it.each<[string, Options]>([
    ['one that does not answer', { conditions: [] }], ['one whose disk is full', { conditions: ['Ready', 'DiskPressure'] }],
    ['one that is still joining', { taints: [{ effect: 'NoSchedule' }] }], ['one that takes no more work', { unschedulable: true }],
  ])('leave out %s', async (_, options) => expect(await go([home, machine('two', options)])).toEqual([]))
  it("are none while home doesn't answer or its disk is full, since the run's files are there", async () => {
    for (const conditions of [[], ['Ready', 'DiskPressure']]) expect(await go([machine('home', { conditions }), machine('two')])).toEqual([])
  })
})

it('reads the amounts Kubernetes writes @SC-2633', () => {
  expect(['512Mi', '50m', '2', '1Gi', '128974848', '129M'].map(amount)).toEqual([536870912, 0.05, 2, 1073741824, 128974848, 129e6])
  expect(() => amount('much')).toThrow('Not an amount')
})
