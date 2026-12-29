import { describe, expect, it } from 'vitest'
import { COMPUTER_SIZES, computerIdOf, computerNamespace } from '@agenthix/core'
import { ClusterError, type ClusterApi } from '../../agents/cluster/api'
import type { ClusterSite } from '../../agents/cluster/place'
import { Computers } from '../computers'
import { roomForComputer } from '../room'

const GIB = 1024 ** 3
type Wants = { memory: string; on?: string; label?: string; free?: number; ready?: string }
const node = (name: string, { memory, label = 'on', free = 80, ready = 'True' }: Wants) => ({
  metadata: { name, labels: { 'agenthix.io/computers': label }, annotations: { 'agenthix.io/disk': JSON.stringify({ freeBytes: free * GIB, totalBytes: 100 * GIB }) } },
  status: { allocatable: { cpu: '4', memory }, conditions: [{ type: 'Ready', status: ready }], addresses: [] },
})
const pod = (on: string | null, memory: string) => ({
  spec: { ...(on ? { nodeName: on } : {}), containers: [{ resources: { requests: { memory, cpu: '100m' } } }] },
  status: { conditions: [{ type: 'PodScheduled', status: on ? 'True' : 'False' }] },
})

/** A cluster that keeps what it is given. */
function cluster(nodes: object[], pods: object[] = [], fails?: string) {
  const [spaces, machines, asked]: [Map<string, object>, Map<string, { spec: { nodeSelector: Record<string, string> } }>, string[]] = [new Map(), new Map(), []]
  const policies: object[] = []
  const api = {
    apply: (path: string, object: object) => { asked.push(`apply ${path}`); if (path.endsWith('/networkpolicies/only')) policies.push(object); if (path.startsWith('/api/v1/namespaces/')) spaces.set(path.split('/').pop()!, object); return Promise.resolve() },
    call: (method: string, path: string, ask?: { body?: object }) => {
      asked.push(`${method} ${path}`)
      if (path === '/api/v1/nodes') return Promise.resolve({ items: nodes })
      if (path.startsWith('/api/v1/pods')) return Promise.resolve({ items: pods })
      const at = /namespaces\/([^/?]+)/.exec(path)?.[1] ?? ''
      if (method === 'POST') {
        if (fails) return Promise.reject(new ClusterError(403, fails))
        machines.set(at, ask!.body as never)
        return Promise.resolve({})
      }
      if (method === 'DELETE') {
        const [from, what] = path.includes('virtualmachineinstances') ? [machines, 'machine'] : [spaces, 'namespace']
        return from.delete(at) ? Promise.resolve({}) : Promise.reject(new ClusterError(404, `no ${what}`))
      }
      if (method === 'GET' && path === `/api/v1/namespaces/${at}`) return spaces.has(at) ? Promise.resolve(spaces.get(at)) : Promise.reject(new ClusterError(404, 'no namespace'))
      if (path.startsWith('/api/v1/namespaces?')) return Promise.resolve({ items: [...spaces.values()] })
      return Promise.resolve({ items: [...machines].map(([namespace, { spec }]) => ({ metadata: { namespace }, spec, status: { phase: 'Running', nodeName: 'a' } })) })
    },
  } as unknown as ClusterApi
  return { api, spaces, machines, asked, policies }
}
const SITE = { endpoints: { namespace: 'site', labels: {}, ports: [4000] }, machines: ['203.0.113.7'], called: { name: 'site', address: '10.43.0.20' } } as unknown as ClusterSite
const OF = { projectId: 'p1', projectName: 'Storefront', forUserId: 'u1', environment: 'Development' }
const on = (c: ReturnType<typeof cluster>) => new Computers(c.api, SITE, () => 'agenthix-computer:1')

describe('where a Computer may start @SC-2639', () => {
  const room = (nodes: object[], pods: object[] = []) => roomForComputer(cluster(nodes, pods).api)

  it('is the machine with the most memory left, of those that may run one', async () => {
    expect(await room([node('a', { memory: '16Gi' }), node('b', { memory: '32Gi' }), node('c', { memory: '64Gi', label: 'ending' })], [pod('b', '20Gi')])).toEqual({ machine: 'a' })
  })
  it('is a larger machine for a larger one', async () => {
    const nodes = [node('a', { memory: '16Gi' }), node('b', { memory: '32Gi' })]
    expect(await roomForComputer(cluster(nodes, [pod('b', '18Gi')]).api, COMPUTER_SIZES[12])).toBe('memory')
    expect(await roomForComputer(cluster(nodes, [pod('b', '8Gi')]).api, COMPUTER_SIZES[12])).toEqual({ machine: 'b' })
  })
  it('leaves a share of the memory for runs', async () => {
    expect(await room([node('a', { memory: '16Gi' })], [pod('a', '7Gi')])).toEqual({ machine: 'a' })
    expect(await room([node('a', { memory: '16Gi' })], [pod('a', '8Gi')])).toBe('memory')
  })
  it('is not said to be short of memory by a machine that is too small whatever is freed', async () => {
    const nodes = [node('a', { memory: '8Gi' }), node('b', { memory: '32Gi', ready: 'False' })]
    expect(await roomForComputer(cluster(nodes).api, COMPUTER_SIZES[12])).toBe('full')
  })
  it('is not the machine its own agent leaves too little memory on', async () => {
    const small = [node('a', { memory: '7316812Ki' })]
    const always = [pod('a', '96Mi'), pod('a', '325Mi')]
    expect(await room(small, always)).toEqual({ machine: 'a' })
    expect(await room(small, [...always, pod('a', '512Mi')])).toBe('memory')
  })
  it('is nowhere while a run waits for a place', async () => {
    expect(await room([node('a', { memory: '32Gi' })], [pod(null, '1Gi')])).toBe('full')
  })
  it('is not one whose disk is filling, or that does not answer', async () => {
    expect(await room([node('a', { memory: '32Gi', free: 20 })])).toBe('full')
    expect(await room([node('a', { memory: '32Gi', ready: 'False' })])).toBe('full')
  })
  it('says when no machine may run one, and when none could ever hold one', async () => {
    expect(await room([node('a', { memory: '32Gi', label: 'ending' })])).toBe('none')
    expect(await room([node('a', { memory: '5Gi' })])).toBe('small')
  })
})

describe('a Computer @SC-2639', () => {
  it('starts behind its own network rules, in a namespace of its own', async () => {
    const c = cluster([node('a', { memory: '16Gi' })])
    expect(await on(c).start('c1', 't', OF)).toEqual({ machine: 'a' })
    const made = c.asked.filter(a => !a.startsWith('GET'))
    expect(made.map(a => a.split('/').at(-1))).toEqual(['agenthix-computer-c1', 'only', 'virtualmachineinstances'])
    expect(await on(c).found()).toMatchObject([{ id: 'c1', state: 'running', machine: 'a' }])
    const { spec } = c.machines.get('agenthix-computer-c1') as unknown as { spec: { tolerations: object[]; volumes: { cloudInitNoCloud?: { userData: string } }[] } }
    // The cluster gives up what does not say so once its machine has been away for 5 minutes.
    expect(spec.tolerations).toEqual(['not-ready', 'unreachable'].map(what => ({ key: `node.kubernetes.io/${what}`, operator: 'Exists', effect: 'NoExecute' })))
    expect(JSON.parse(spec.volumes[1]!.cloudInitNoCloud!.userData)).toEqual({ site: 'http://10.43.0.20:4203', computerId: 'c1', ticket: 't' })
  })
  it('keeps with it whose it is, and once it has entered what it proves itself with', async () => {
    const c = cluster([node('a', { memory: '16Gi' })])
    await on(c).start('c1', 't', OF)
    expect(await on(c).found()).toMatchObject([{ of: { ...OF, secretHash: null } }])
    const before = c.spaces.get('agenthix-computer-c1') as { metadata: { labels: object } }
    await on(c).entered('c1', 'h')
    expect(await on(c).found()).toMatchObject([{ of: { ...OF, secretHash: 'h' } }])
    expect(c.spaces.get('agenthix-computer-c1')).toMatchObject({ metadata: { labels: before.metadata.labels } })
  })
  it('is not made again by an entry that comes as it ends', async () => {
    const c = cluster([node('a', { memory: '16Gi' })])
    await expect(on(c).entered('c1', 'h')).rejects.toThrow()
    expect(c.spaces.size).toBe(0)
  })
  it('is found where it says nothing of whose it is', async () => {
    const c = cluster([node('a', { memory: '16Gi' })])
    await on(c).start('c1', 't', OF)
    delete (c.spaces.get('agenthix-computer-c1') as { metadata: { annotations?: object } }).metadata.annotations
    expect(await on(c).found()).toEqual([{ id: 'c1', state: 'running', machine: 'a' }])
  })
  it('is kept off the addresses the Site is seen from, as they are when it starts', async () => {
    const c = cluster([node('a', { memory: '32Gi' })])
    let seen = ['198.51.100.9']
    const computers = new Computers(c.api, SITE, () => 'agenthix-computer:1', () => seen)
    await computers.start('c1', 't', OF)
    seen = ['198.51.100.10']
    await computers.start('c2', 't', OF)
    const closed = c.policies.map(p => /"except":(\[[^\]]*\])/.exec(JSON.stringify(p))![1]!)
    expect(closed[0]).toContain('"203.0.113.7/32","198.51.100.9/32"')
    expect(closed[1]).toContain('"203.0.113.7/32","198.51.100.10/32"')
  })
  it('is never given a place another was just given, whose pod is not there yet', async () => {
    const computers = on(cluster([node('a', { memory: '10Gi' })]))
    expect(await Promise.all([computers.start('c1', 't', OF), computers.start('c2', 't', OF)])).toEqual([{ machine: 'a' }, 'memory'])
  })
  it('leaves nothing when it could not start, and the next one can', async () => {
    const c = cluster([node('a', { memory: '16Gi' })], [], 'denied')
    const computers = on(c)
    await expect(computers.start('c1', 't', OF)).rejects.toThrow('denied')
    expect(c.spaces.size).toBe(0)
    await expect(computers.start('c2', 't', OF)).rejects.toThrow('denied')
  })
  it('is found as ended while its namespace is there and its machine is not', async () => {
    const c = cluster([node('a', { memory: '16Gi' })])
    await on(c).start('c1', 't', OF)
    c.machines.clear()
    expect(await on(c).found()).toMatchObject([{ id: 'c1', state: 'ended', machine: null }])
    await on(c).end('c1')
    expect(await on(c).found()).toEqual([])
  })
  it('has a namespace only its own id leads to', () => {
    expect(computerIdOf(computerNamespace('abc-1'))).toBe('abc-1')
    for (const id of ['', '-a', 'A', 'a/b', 'a'.repeat(40)]) expect(() => computerNamespace(id)).toThrow()
    expect(computerIdOf('agenthix-runs-x')).toBeNull()
  })
})
