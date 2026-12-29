import { podAddressOf } from '@agenthix/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { recordCluster, type ClusterMachine } from '../../state/installation'
import { recordKept } from '../../state/installation'
import { keepFiles, watchFiles } from '../files'
import { filesManifests } from '../filesPod'
import { JOINING_TAINT, LEAVING_TOLERATION } from '../k3s'
import type { Machine } from '../machine'

const parts = { image: 'host@sha256:1', machine: 'agenthix-1', root: '/srv/site/data', clients: ['10.42.1.0', '10.42.2.0'], machines: ['agenthix-1', 'agenthix-2', 'agenthix-3'] }
type Applied = { kind: string; spec: { clusterIP?: string; template: { spec: { containers: { env: { name: string; value: string }[] }[] } } } }
type Policy = { kind: string; spec: { ingress: unknown[]; egress: unknown[] } }
const policyFor = (clients: string[]) => (filesManifests({ ...parts, clients }) as Policy[]).find(o => o.kind === 'NetworkPolicy')!.spec

describe('the files server in the cluster @SC-2625', () => {
  it('starts on a machine that joins, which is opened to work only once it answers, and stays on one that leaves', () => {
    const pod = (filesManifests(parts) as { kind: string; spec: { template: { spec: { priorityClassName: string; tolerations: { key: string }[] } } } }[]).find(o => o.kind === 'Deployment')!.spec.template.spec
    expect(pod.tolerations.map(t => t.key)).toEqual([LEAVING_TOLERATION.key, JOINING_TAINT])
    // Nor does it go before an agent when memory runs out: the other machines reach these files through it.
    expect(pod.priorityClassName).toBe('system-node-critical')
  })

  it("is reached from the other machines alone, by none of the pods on them", () => {
    expect(policyFor(parts.clients)).toMatchObject({ egress: [], ingress: [{ from: [{ ipBlock: { cidr: '10.42.1.0/32' } }, { ipBlock: { cidr: '10.42.2.0/32' } }], ports: [{ protocol: 'TCP', port: 2049 }] }] })
    expect(policyFor([]).ingress).toEqual([])
  })

  it('knows a machine by its own address among the pods', () => {
    expect(podAddressOf('10.42.3.0/24')).toBe('10.42.3.0')
    for (const other of ['', '10.42.3.7/24', '192.168.1.0/24', '10.42.0.0,*']) expect(podAddressOf(other), other).toBeNull()
  })
})

describe('keeping it @SC-2625', () => {
  let m: FakeMachine
  let ran: string[]
  let fails: string | null = null
  let failsAt = ''
  afterEach(() => { m.cleanup(); fails = null; failsAt = ''; vi.useRealTimers() })

  function at(cluster: ClusterMachine) {
    m = fakeMachine()
    ran = []
    const ok = (command: readonly string[], options?: { input?: string }) => {
      ran.push([...command, options?.input ?? ''].join(' '))
      if (fails && ran.at(-1)!.includes(failsAt)) return Promise.reject(new Error(fails))
      if (command[0] === 'cat') return Promise.resolve('agenthix-1\nagenthix-2\nagenthix-3')
      return Promise.resolve(command.includes('nodes') ? JSON.stringify({ items: [
        { metadata: { name: 'agenthix-1' }, spec: { podCIDR: '10.42.0.0/24' } }, { metadata: { name: 'agenthix-2' }, spec: { podCIDR: '10.42.1.0/24' } },
        { metadata: { name: 'agenthix-3' }, spec: { podCIDR: '10.42.2.0/24' } },
      ] }) : '')
    }
    const machine = { ok, script: (_: string, args: readonly string[] = []) => ok(['script', ...args]), imageHere: () => Promise.resolve(null), giveImage: () => Promise.resolve() }
    Object.assign(m.ctx, { machineItself: machine as unknown as Machine, machine: { ...m.ctx.machine, hostServiceVersion: 'dev' } })
    recordCluster(m.ctx.state, cluster)
  }
  const first = { machine: 'agenthix-1', address: '192.168.1.20' }
  const second = { machine: 'agenthix-2', address: '192.168.1.21', fingerprint: 'a'.repeat(64), membershipId: 'a'.repeat(8) }
  const further: ClusterMachine = { ...second, joined: { server: '192.168.1.20', machines: ['192.168.1.20', '192.168.1.21'], root: '/srv/site/data', membershipId: 'member-2' } }

  it('serves to the machines the Site let in, and to no other that is in the cluster', async () => {
    at({ ...first, others: [second] })
    await keepFiles(m.ctx)
    const applied = ran.find(l => l.includes(' apply '))!
    expect(applied).toContain('"FILES_CLIENTS","value":"10.42.1.0"')
    expect(applied).not.toContain('10.42.2.0')
  })

  it("has every machine serve its own folder, all of it to the Site's first alone", async () => {
    at({ ...first, others: [second, { machine: 'agenthix-3', address: '192.168.1.22', fingerprint: 'b'.repeat(64), membershipId: 'b'.repeat(8) }] })
    await keepFiles(m.ctx, 'agenthix-3')
    const objects = ran.filter(l => l.includes(' apply ')).flatMap(l => l.slice(l.indexOf('{')).split('\n').filter(Boolean)).flatMap(l => { const o = JSON.parse(l) as { kind: string; items?: Applied[] }; return o.items ?? [o as Applied] })
    const served = objects.filter(o => o.kind === 'Deployment').map(o => Object.fromEntries(o.spec.template.spec.containers[0]!.env.map(e => [e.name, e.value])))
    expect(served.map(e => [e.SITE_ROOT, e.FILES_CLIENTS, e.FILES_WHOLE])).toEqual([
      ['/home/sam/.agenthix/site/data', '10.42.1.0,10.42.2.0', ''],
      ['/home/sam/.agenthix/site/data-homes/agenthix-2', '10.42.0.0,10.42.2.0', '10.42.0.0'],
      ['/home/sam/.agenthix/site/data-homes/agenthix-3', '10.42.0.0,10.42.1.0', '10.42.0.0'],
    ])
    expect(objects.filter(o => o.kind === 'Service').map(o => o.spec.clusterIP)).toEqual(['10.43.0.64', '10.43.0.65', '10.43.0.66'])
    // The new one's is waited for and mounted; one that is off would hold up nothing.
    expect(ran.filter(l => l.includes('rollout')).map(l => /files-\S+/.exec(l)![0])).toEqual(['files-agenthix-1', 'files-agenthix-3'])
    expect(ran.at(-1)).toBe('script /home/sam/.agenthix/site/data-homes/agenthix-3 10.43.0.66 .whole ')
  })

  it("has a further machine mount every other's, and none that is off keeps the rest away", async () => {
    vi.useFakeTimers()
    at(further)
    fails = 'no answer'
    failsAt = '10.43.0.66'
    const said: string[] = []
    const stop = watchFiles(m.ctx, line => said.push(line))
    await vi.advanceTimersByTimeAsync(1_000)
    stop()
    expect(ran.filter(l => l.includes(' 10.43.'))).toEqual(['script /srv/site/data 10.43.0.64  ', 'script /srv/site/data-homes/agenthix-3 10.43.0.66  '])
    expect(said).toEqual([expect.stringMatching(/agenthix-3 could not be reached.*no answer/)])
  })

  it("waits for the network to let it through to a machine that joins, a minute at most", async () => {
    vi.useFakeTimers()
    const third = { machine: 'agenthix-3', address: '192.168.1.22', fingerprint: 'b'.repeat(64), membershipId: 'b'.repeat(8) }
    const mounts = () => ran.filter(l => l.includes(failsAt)).length
    at({ ...first, others: [second, third] })
    fails = 'mount() failed: No route to host'
    failsAt = 'data-homes/agenthix-3 '
    let ended: unknown = null
    const joins = () => { ended = null; void keepFiles(m.ctx, 'agenthix-3').then(() => { ended = 'mounted' }, (err: Error) => { ended = err.message }) }
    joins()
    await vi.advanceTimersByTimeAsync(7000)
    expect([ended, mounts()]).toEqual([null, 3])
    fails = null
    await vi.advanceTimersByTimeAsync(3000)
    expect([ended, mounts()]).toEqual(['mounted', 4])
    fails = 'mount() failed: No route to host'
    joins()
    await vi.advanceTimersByTimeAsync(65_000)
    expect(ended).toContain('No route to host')
  })

  it('is taken away once the Site has one machine', async () => {
    at({ ...first, others: [] })
    await keepFiles(m.ctx)
    expect(ran.some(l => l.includes('delete namespace agenthix-files'))).toBe(true)
  })

  it("is not a further machine's to keep: it mounts the Site's folder, and says once why it can't", async () => {
    vi.useFakeTimers()
    at(further)
    fails = 'no route'
    const said: string[] = []
    const stop = watchFiles(m.ctx, line => said.push(line))
    await vi.advanceTimersByTimeAsync(25_000)
    expect(said).toEqual([expect.stringContaining('ready to serve'), expect.stringContaining('no route')])
    expect(ran[0]).toBe('script /srv/site/data-homes/agenthix-2 ')
    expect(ran[1]).toBe('script /srv/site/data 10.43.0.64  ')
    fails = null
    await vi.advanceTimersByTimeAsync(10_000)
    const tries = ran.length
    await vi.advanceTimersByTimeAsync(50_000)
    expect(ran.length).toBe(tries)
    stop()
    await keepFiles(m.ctx)
    expect(ran.length).toBe(tries)
  })

  it('makes no folder on a machine that joins while the files it kept are still to go there', async () => {
    vi.useFakeTimers()
    at(further)
    recordKept(m.ctx.state, { machine: 'agenthix-5', folder: '/srv/site/data-homes/agenthix-5' })
    const stop = watchFiles(m.ctx, () => {})
    await vi.advanceTimersByTimeAsync(1_000)
    expect(ran).not.toContain('script /srv/site/data-homes/agenthix-2 ')
    recordKept(m.ctx.state, null)
    await vi.advanceTimersByTimeAsync(61_000)
    expect(ran).toContain('script /srv/site/data-homes/agenthix-2 ')
    stop()
  })
})
