/** Which machine counts as lost, and what then happens to a container on it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClusterError, type ClusterApi } from '../api'
import { LostMachines, type Away } from '../lostMachines'

const NAME = 'agent-one'
let node: { ready: string; boot: string } | 'gone' | 'no answer'
let pod: { machine: string; phase: string } | null
let answers: boolean
const removed: string[] = []
const told: string[] = []

const api = {
  call: async (_method: string, path: string) => {
    // As the Site's account is: it may list the machines, and not ask for one.
    if (path.startsWith('/api/v1/nodes/')) throw new ClusterError(403, 'not yours')
    if (path === '/api/v1/nodes') {
      if (node === 'no answer') throw new Error('The cluster did not answer')
      return { items: node === 'gone' ? [] : [{ metadata: { name: 'two' }, status: { nodeInfo: { bootID: node.boot }, conditions: [{ type: 'Ready', status: node.ready }] } }] }
    }
    if (!pod) throw new ClusterError(404, 'not found')
    return { spec: { nodeName: pod.machine }, status: { phase: pod.phase } }
  },
} as unknown as ClusterApi
const on = {
  run: async () => { if (!answers) throw new Error('No answer'); return { stdout: '', stderr: '' } },
  remove: vi.fn(async (name: string) => { removed.push(name); return 'removed' as const }),
}
const started: Away[] = []
const machines = () => {
  const all = new LostMachines(api, on, name => told.push(name), 5, 60)
  return { watch: async (name: string, machine: string) => { const away = await all.watch(name, machine); started.push(away); return away } }
}
afterEach(() => started.splice(0).forEach(a => a.stop()))

beforeEach(() => {
  node = { ready: 'True', boot: 'a' }
  pod = { machine: 'two', phase: 'Running' }
  answers = true
  removed.length = told.length = 0
  on.remove.mockClear()
})

describe('a machine that stops answering @SC-2635', () => {
  it('loses its container without anything having failed there yet', async () => {
    const away = await machines().watch(NAME, 'two')
    node = { ready: 'Unknown', boot: 'a' }
    await vi.waitFor(() => expect(told).toEqual([NAME]))
    expect(await away.lost()).toBe(true)
    expect(removed).toEqual([NAME])
  })

  it('is waited for when a run fails before the cluster has missed it', async () => {
    const away = await machines().watch(NAME, 'two')
    answers = false
    setTimeout(() => { node = { ready: 'Unknown', boot: 'a' } }, 20)
    expect(await away.lost()).toBe(true)
  })

  it('is lost too when it left the cluster, or started again meanwhile', async () => {
    const left = await machines().watch(NAME, 'two')
    node = 'gone'
    expect(await left.lost()).toBe(true)
    node = { ready: 'True', boot: 'a' }
    const restarted = await machines().watch(NAME, 'two')
    node = { ready: 'True', boot: 'b' }
    expect(await restarted.lost()).toBe(true)
  })

  it('is given up once for all the runs in one container', async () => {
    const all = machines()
    const [first, second] = [await all.watch(NAME, 'two'), await all.watch(NAME, 'two')]
    node = { ready: 'Unknown', boot: 'a' }
    expect(await Promise.all([first.lost(), second.lost()])).toEqual([true, true])
    expect(on.remove).toHaveBeenCalledTimes(1)
  })

  it('takes nothing from a container started since under the same name elsewhere', async () => {
    const away = await machines().watch(NAME, 'two')
    pod = { machine: 'one', phase: 'Running' }
    node = { ready: 'Unknown', boot: 'a' }
    expect(await away.lost()).toBe(true)
    expect(removed).toEqual([])
  })
})

describe('a run that failed for a reason of its own @SC-2635', () => {
  it('did not lose its machine while its container answers', async () => {
    expect(await (await machines().watch(NAME, 'two')).lost()).toBe(false)
  })

  it('nor when its container ended or was removed', async () => {
    answers = false
    pod = { machine: 'two', phase: 'Failed' }
    expect(await (await machines().watch(NAME, 'two')).lost()).toBe(false)
    pod = null
    expect(await (await machines().watch(NAME, 'two')).lost()).toBe(false)
  })

  it('nor when only the cluster is silent, after a wait', async () => {
    const away = await machines().watch(NAME, 'two')
    node = 'no answer'
    answers = false
    expect(await away.lost()).toBe(false)
    expect(removed).toEqual([])
  })
})

it('is watched no more once its last run has ended @SC-2635', async () => {
  const all = machines()
  const [first, second] = [await all.watch(NAME, 'two'), await all.watch(NAME, 'two')]
  first.stop()
  first.stop()
  node = { ready: 'Unknown', boot: 'a' }
  await vi.waitFor(() => expect(told).toEqual([NAME]))
  second.stop()
  node = { ready: 'True', boot: 'a' }
  const third = await all.watch(NAME, 'two')
  third.stop()
  node = { ready: 'Unknown', boot: 'a' }
  await new Promise(r => setTimeout(r, 30))
  expect(told).toEqual([NAME])
})
