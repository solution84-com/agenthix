import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseServed, servedList } from '@agenthix/core'
import type { AgentAsk } from '../../runtime/containers/startAgent'
import { containerNameFor } from '../../runtime/containerLabels'
import type { ContainerKey } from '../../runtime/containerTypes'
import { agentManifests } from '../agentPod'
import type { ClusterSite } from '../place'
import { FOLDERS_ANNOTATION } from '../served'
import { podNow } from '../lostLines'
import { startOnCluster } from '../startAgent'
import type { ClusterApi } from '../api'

const ROOT = '/srv/site'
const site: ClusterSite = {
  machine: 'one', root: ROOT, machines: ['192.0.2.1'], called: { name: 'site', address: '10.0.0.9' },
  endpoints: { namespace: 'agenthix', labels: { app: 'site' }, ports: [1] },
}
const KEY: ContainerKey = { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } }
const ask = (key = KEY, code: string[] = []): AgentAsk => ({
  name: containerNameFor(key), key,
  ctx: { handle: 'coder', runtime: 'claude-code', sessionId: 's1', credential: { kind: 'secret-credential' } as never },
  mounts: {
    boundary: { hostDir: `${ROOT}/projects/p1/container`, containerDir: '/projects/p1' }, folders: [], locationMode: key.mode,
    readOnly: code.map(id => ({ hostDir: `${ROOT}/projects/p1/code/${id}`, containerDir: `/projects/p1/workspaces/${id}` })),
  },
  limits: { memory: '1g', pidsLimit: '4096', cpus: '2' },
})
type Made = { kind: string; metadata: { name: string }; spec: { local: { path: string } } }
const volumesOf = (a: AgentAsk) => Object.fromEntries((agentManifests(a, site).around as Made[]).filter(m => m.kind === 'PersistentVolume').map(m => [m.metadata.name.split('-').slice(-1)[0], m.spec.local.path]))
type Pod = { spec: { containers: { volumeMounts: { name: string; mountPath: string; subPath?: string; readOnly?: boolean }[] }[]; dnsConfig?: object } }
const podOf = (a: AgentAsk) => agentManifests(a, site).pod as Pod
const mountsOf = (a: AgentAsk) => podOf(a).spec.containers[0]!.volumeMounts

beforeEach(() => { vi.stubEnv('SITE_ROOT', ROOT) })
afterEach(() => { vi.unstubAllEnvs() })

describe("an agent's container as a pod @SC-2636", () => {
  it('has time to end, which without it Kubernetes would not wait for, and is known by its own id once it runs', async () => {
    expect((podOf(ask()) as { spec: { terminationGracePeriodSeconds?: number } }).spec.terminationGracePeriodSeconds).toBeGreaterThan(0)
    const metadata = { uid: 'its own id' }
    const call = async (_: string, path: string) => (path.startsWith('/api/v1/nodes') ? { items: [{ metadata: { name: 'one' }, status: { conditions: [] } }] } : { metadata, spec: {}, status: { phase: 'Running' } })
    await startOnCluster({ call, apply: async () => {} } as unknown as ClusterApi, site, ask())
    expect(podNow(ask().name)).toBe('its own id')
  })
  it('gives each folder of the machine one volume, whose name and folder stay when a later start mounts more', () => {
    const first = volumesOf(ask())
    const later = volumesOf(ask(KEY, ['w1', 'w2']))
    expect(first).toEqual({
      container: `${ROOT}/projects/p1/container`, homes: `${ROOT}/homes/users/u1/p1`,
      staging: `${ROOT}/run-staging/users/u1/p1`, scratch: `${ROOT}/run-scratch/users/u1/p1`,
    })
    expect(later).toEqual({ ...first, code: `${ROOT}/projects/p1/code` })
  })

  it("mounts a repository's own folder read-only inside the place, after it", () => {
    const mounts = mountsOf(ask(KEY, ['w1']))
    const at = (path: string) => mounts.findIndex(m => m.mountPath === path)
    expect(mounts[at('/projects/p1/workspaces/w1')]).toMatchObject({ name: 'code', subPath: 'w1', readOnly: true })
    expect(at('/projects/p1/workspaces/w1')).toBeGreaterThan(at('/projects/p1'))
  })

  it('gives a role that only reads a read-only place and no scratch', () => {
    const mounts = mountsOf(ask({ ...KEY, mode: 'ro' }))
    expect(mounts.find(m => m.mountPath === '/projects/p1')).toMatchObject({ readOnly: true })
    expect(mounts.some(m => m.mountPath === '/run/scratch')).toBe(false)
  })

  it('uses the image the machine was given, never one fetched as it starts, whatever its name says', () => {
    expect(podOf(ask()).spec.containers[0]).toMatchObject({ imagePullPolicy: 'IfNotPresent' })
  })

  it('sets aside what an agent holds, and never more than its limit, which Kubernetes refuses', () => {
    const asked = (memory: string) => (agentManifests({ ...ask(), limits: { ...ask().limits, memory } }, site).pod as { spec: { containers: { resources: { requests: { memory: string } } }[] } }).spec.containers[0]!.resources.requests.memory
    expect([asked('2g'), asked('256m')]).toEqual([String(512 * 1024 ** 2), String(256 * 1024 ** 2)])
  })

  it('gives an answering run no name server', () => {
    expect(podOf(ask({ ...KEY, mode: 'ro', offline: true })).spec.dnsConfig).toEqual({ nameservers: ['127.0.0.1'] })
    expect(podOf(ask()).spec.dnsConfig).toBeUndefined()
  })

  it('names its folders for the files server, and no machine: any of the Site\'s may run it', () => {
    const { around, pod } = agentManifests(ask(KEY, ['w1']), site)
    const folders = (pod as { metadata: { annotations: Record<string, string> } }).metadata.annotations[FOLDERS_ANNOTATION]!
    expect((JSON.parse(folders) as string[]).sort()).toEqual(['homes/users/u1/p1', 'projects/p1/code', 'projects/p1/container', 'run-scratch/users/u1/p1', 'run-staging/users/u1/p1'])
    expect(parseServed(servedList((JSON.parse(folders) as string[]).map(folder => ({ folder, to: '10.42.1.0' }))))).not.toBeNull()
    const place = [around.filter(o => (o as { kind: string }).kind !== 'Namespace'), (pod as { spec: object }).spec]
    expect(JSON.stringify(place)).not.toContain('"one"')
  })

  it("holds nothing of the run's credential", () => {
    expect(JSON.stringify(agentManifests(ask(), site))).not.toContain('secret-credential')
  })
})
