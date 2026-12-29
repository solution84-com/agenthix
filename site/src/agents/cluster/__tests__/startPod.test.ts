import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClusterError, type ClusterApi } from '../api'
import { onMachines } from '../siteMachines'
import { startPod } from '../startPod'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const held = (message: string) => ({ phase: 'Pending', conditions: [{ type: 'PodScheduled', status: 'False', reason: 'Unschedulable', message }] })
const NO_MEMORY = '0/1 nodes are available: 1 Insufficient memory.'

/** A cluster that gives the pod `states` in turn, the last one again and again. */
function cluster(...states: object[]): ClusterApi {
  const metadata = { uid: 'u1' }
  const call = (method: string) => Promise.resolve(method === 'POST' ? { metadata } : { metadata, status: states.length > 1 ? states.shift() : states[0] })
  return { call, apply: () => Promise.resolve() } as unknown as ClusterApi
}
/** As Kubernetes 1.37 says it, for any reason a machine takes no pod. */
const TAKES_NONE = "0/2 nodes are available: 1 node(s) didn't match Pod's node affinity/selector, 1 node(s) had untolerated taint(s)."
/** The same, with the pod for machine `one` alone, of which `condition` is so. Of the other machine everything is. */
function onMachine(condition: string, ...states: object[]): ClusterApi {
  const api = cluster(...states)
  const { spec } = onMachines({ spec: {} }, ['one'])
  const machine = (name: string, ...types: string[]) => ({ metadata: { name }, status: { conditions: types.map(type => ({ type, status: 'True' })) } })
  const call = async (method: 'GET', path: string) =>
    path === '/api/v1/nodes' ? { items: [machine('one', condition), machine('two', 'DiskPressure', 'MemoryPressure')] } : { ...await api.call<object>(method, path), spec }
  return { ...api, call } as unknown as ClusterApi
}
const start = async (api: ClusterApi, options: Parameters<typeof startPod>[3]) => {
  const started = startPod(api, 'agent-1', { around: [], pod: {} }, options)
  const settled = started.then(() => 'runs', (err: Error) => err.message)
  await vi.advanceTimersByTimeAsync(60 * 60_000)
  return settled
}

it('waits for room longer than a start may take, and says when it starts and stops waiting @SC-2634', async () => {
  const said: boolean[] = []
  const states = [...Array.from({ length: 900 }, () => held(NO_MEMORY)), { phase: 'Pending' }, { phase: 'Running' }]
  expect(await start(cluster(...states), { withinMs: 300_000, onWaitForRoom: w => said.push(w), stillWanted: () => Promise.resolve(true) })).toBe('runs')
  expect(said).toEqual([true, false])
})

it('waits no more once nobody needs it, and says it stopped waiting @SC-2634', async () => {
  const said: boolean[] = []
  expect(await start(cluster(held(NO_MEMORY)), { onWaitForRoom: w => said.push(w), stillWanted: () => Promise.resolve(false) })).toMatch(/stopped while it waited/)
  expect(said).toEqual([true, false])
})

it('does not wait past its time where nobody can call it off, nor for what no other run gives back @SC-2634', async () => {
  expect(await start(cluster(held(NO_MEMORY)), { withinMs: 5_000 })).toMatch(/no machine had room/)
  expect(await start(cluster(held("0/1 nodes are available: 1 node(s) didn't match PersistentVolume's node affinity.")), { withinMs: 5_000, stillWanted: () => Promise.resolve(true) })).toMatch(/did not start within 5 seconds/)
})

it('says that it waits for a disk that is full, and when that is no longer what it waits for @SC-2634', async () => {
  const said: unknown[][] = []
  const states = [held(TAKES_NONE), held(NO_MEMORY), { phase: 'Running' }]
  expect(await start(onMachine('DiskPressure', ...states), { onWaitForRoom: (...w) => said.push(w), stillWanted: () => Promise.resolve(true) })).toBe('runs')
  expect(said).toEqual([[true, 'disk'], [true, 'slot'], [false]])
})

it('does not wait for a machine that takes no pod for another reason, such as not answering @SC-2634', async () => {
  expect(await start(onMachine('NetworkUnavailable', held(TAKES_NONE)), { withinMs: 5_000, stillWanted: () => Promise.resolve(true) })).toMatch(/did not start within 5 seconds/)
})

describe('with another place to run @SC-2633', () => {
  /** A cluster where home is full and the other place has room from the start or never. `changed`: how many times the pod changes as it is about to be replaced. */
  const go = async ({ offered = () => true, room = true, changed = 0 }: { offered?: (second: number) => boolean; room?: boolean; changed?: number } = {}) => {
    const began = Date.now()
    const second = () => Math.round((Date.now() - began) / 1000)
    const asked: string[] = []
    let on = ''
    const call = (method: string, _: string, { body }: { body?: { on?: string; preconditions?: object } } = {}) => {
      if (method === 'POST') { on = body!.on!; asked.push(`${on} after ${second()}`); return Promise.resolve({ metadata: { uid: `u${asked.length}` } }) }
      if (method === 'DELETE') {
        expect(body!.preconditions).toEqual({ uid: `u${asked.length}`, resourceVersion: '7' })
        return changed-- > 0 ? Promise.reject(new ClusterError(409, 'changed')) : Promise.resolve({})
      }
      const metadata = { uid: `u${asked.length}`, resourceVersion: '7' }
      return Promise.resolve(on === 'away' && room ? { metadata, spec: { nodeName: 'two' }, status: { phase: 'Running' } } : { metadata, spec: {}, status: held(NO_MEMORY) })
    }
    const placed: string[] = []
    const said: boolean[] = []
    const started = startPod({ call, apply: () => Promise.resolve() } as unknown as ClusterApi, 'agent-1', { around: [], pod: { on: 'home' } }, {
      onWaitForRoom: w => said.push(w), stillWanted: () => Promise.resolve(second() < 28),
      otherwise: { afterMs: 10_000, everyMs: 5_000, pod: () => Promise.resolve(offered(second()) ? { on: 'away' } : null) },
      onPlaced: m => { placed.push(m); return Promise.resolve() },
    }).catch(() => {})
    await vi.advanceTimersByTimeAsync(60_000)
    await started
    return { asked, placed, said }
  }
  it('waits for the first a while, then asks for the other and says where it is before it runs', async () => {
    expect(await go()).toEqual({ asked: ['home after 0', 'away after 10'], placed: ['two'], said: [true, false] })
  })
  it('goes on waiting for the first while no other has room, and looks again', async () => {
    expect((await go({ offered: s => s >= 18 })).asked).toEqual(['home after 0', 'away after 20'])
  })
  it('waits for the first again when the other had no room after all', async () => {
    expect((await go({ room: false })).asked).toEqual(['home after 0', 'away after 10', 'home after 15', 'away after 20', 'home after 25'])
  })
  it('looks again when the first one changed as it was to be replaced', async () => {
    expect((await go({ changed: 1 })).asked).toEqual(['home after 0', 'away after 15'])
  })
})
