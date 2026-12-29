/**
 * What keeps a run away from its project's home machine in its place (ADR-0242), as a real cluster has it: which machines
 * it may go to, that no run is stopped to make room for another, and what a full disk stops.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { DISK_ANNOTATION, parseMachineDisk, PRIORITIES } from '@agenthix/core'
import { markDisk } from '../../host/src/cluster/diskMark'
import { siteAccountName } from '../../host/src/cluster/siteAccount'
import { siteRules } from '../../host/src/cluster/siteRules'
import type { ClusterApi } from '../../site/src/agents/cluster/api'
import type { Pod } from '../../site/src/agents/cluster/containers'
import { machinesWithRoom } from '../../site/src/agents/cluster/overflow'
import { awayFromHome, onMachines } from '../../site/src/agents/cluster/siteMachines'
import { waitsFor } from '../../site/src/agents/cluster/startPod'
import { apply, create, first, hostOf, kubectl, memoryOf, must, pod, removeNamespaces, run, second, until, type Machine } from './harness'
import { refuses, removeSiteRules, without } from './harness/guards'
import { kubeletFile } from './harness/k3sSettings'
import { siteApi } from './harness/siteApi'

const SITE = 'busy-site'
const RUNS = 'agenthix-runs-busy'
const FILL = '/var/lib/agenthix-busy-fill'

const asking = (name: string, mib: number) => {
  const { nodeSelector: _, ...spec } = pod({ namespace: RUNS, name, on: second }).spec
  return { ...pod({ namespace: RUNS, name, on: second }), spec: { ...spec, containers: spec.containers.map(c => ({ ...c, resources: { requests: { memory: `${mib}Mi`, cpu: '10m' } } })) } }
}
const read = (name: string) => JSON.parse(must(kubectl(['-n', RUNS, 'get', 'pod', name, '-o', 'json']), 'Not read')) as Pod
const running = (name: string) => must(kubectl(['-n', RUNS, 'wait', '--for=condition=Ready', `pod/${name}`, '--timeout=90s']), `${name} did not start`)
const drop = (...names: string[]) => must(kubectl(['-n', RUNS, 'delete', 'pod', ...names, '--ignore-not-found', '--timeout=60s']), 'Not deleted')
const diskOf = (m: Machine) => parseMachineDisk(must(kubectl(['get', 'node', m.name, '-o', `jsonpath={.metadata.annotations.${DISK_ANNOTATION.replaceAll('.', '\\.')}}`]), 'Not read'))
const unasked = () => memoryOf(second).unasked

const waiting = async (name: string, what: 'slot' | 'disk') => {
  for (let i = 0; i < 30 && await waitsFor(api, read(name)) !== what; i++) await new Promise(r => setTimeout(r, 1000))
  expect(await waitsFor(api, read(name)), JSON.stringify(read(name).status)).toBe(what)
}

let api: ClusterApi
let close = () => {}

beforeAll(async () => {
  if (without('disk-settings')) await kubeletFile(false, second)
  const site = await siteApi(SITE)
  api = site.api
  close = site.close
  const rules = siteRules({ root: '/var/lib/agenthix-busy-test', account: siteAccountName(SITE) }) as { kind: string }[]
  // How one treats others is fixed once it is made.
  kubectl(['delete', 'priorityclass', ...Object.values(PRIORITIES), '--ignore-not-found'])
  apply(rules.map(r => (r.kind === 'PriorityClass' && without('no-preemption') ? { ...r, preemptionPolicy: 'PreemptLowerPriority' } : r)))
  apply([{ apiVersion: 'v1', kind: 'Namespace', metadata: { name: RUNS, labels: { 'agenthix.io/kind': 'runs', 'pod-security.kubernetes.io/enforce': 'restricted' } } }])
}, 300_000)
afterAll(async () => {
  run(second, `rm -f ${FILL}; systemctl restart k3s-agent`)
  await kubeletFile(true, second)
  close()
  removeNamespaces(RUNS, SITE)
  removeSiteRules()
  kubectl(['delete', 'clusterrolebinding,clusterrole', 'agenthix-site', '--ignore-not-found'])
}, 300_000)

describe('which other machine has room', () => {
  test("each machine says how full its own disk is, and can say nothing of another's", async () => {
    await markDisk(hostOf(first), first.name, '/var/lib/not-there/yet', false)
    await markDisk(hostOf(second), second.name, '/', true)
    for (const m of [first, second]) {
      const [free, total] = run(m, "df -Pk / | awk 'NR == 2 { print $4, $3 + $4 }'").out.split(' ').map(k => Number(k) * 1024) as [number, number]
      const said = diskOf(m)!
      expect(Math.abs(said.totalBytes - total)).toBeLessThan(2 ** 28)
      expect(Math.abs(said.freeBytes - free)).toBeLessThan(2 ** 28)
    }
    await expect((async () => markDisk(hostOf(second), first.name, '/', true))()).rejects.toThrow(/not allowed to|forbidden/i)
  })
  test('one with memory to spare for its own projects has, and no other', async () => {
    expect(await machinesWithRoom(api, first.name, asking('x', 512))).toEqual([second.name])
    apply([onMachines(asking('filler', Math.floor(unasked() * 0.75) - 400), [second.name])])
    running('filler')
    expect(await machinesWithRoom(api, first.name, asking('x', 512))).toEqual([])
    drop('filler')
  })
})

describe('when a machine has no room', () => {
  refuses('no-preemption', 'a run at home waits, and the run from elsewhere works on', async () => {
    apply([awayFromHome(onMachines(asking('from-elsewhere', unasked() - 200), [second.name]))])
    running('from-elsewhere')
    const { uid } = read('from-elsewhere').metadata
    apply([onMachines(asking('at-home', 512), [second.name])])
    await waiting('at-home', 'slot')
    await new Promise(r => setTimeout(r, 10_000))
    const still = read('from-elsewhere')
    expect([still.metadata.uid, still.metadata.deletionTimestamp, still.status?.phase]).toEqual([uid, undefined, 'Running'])
    drop('from-elsewhere')
    running('at-home')
    drop('at-home')
  })
  test("the Site can put no run before the cluster's own parts", () => {
    const greedy = asking('greedy', 16)
    const asked = { ...greedy, spec: { ...greedy.spec, priorityClassName: 'system-node-critical' } }
    const said = kubectl(['--as', siteAccountName(SITE), 'create', '-f', '-'], JSON.stringify(asked))
    expect(said.ok).toBe(false)
    expect(said.out).toMatch(/never given another part of the cluster's place/)
    expect(create(asked).ok, 'refused to the Site alone').toBe(true)
    drop('greedy')
  })
})

describe('when a machine has almost no disk left', () => {
  refuses('disk-settings', 'what runs there goes on, and nothing more is placed there', async () => {
    drop('from-elsewhere', 'at-home')
    apply([onMachines(asking('works-on', 64), [second.name])])
    running('works-on')
    // Of 100 parts, 3 stay free. The space is set aside, not written.
    must(run(second, `fallocate -l $(df -Pk / | awk 'NR == 2 { printf "%.0f", ($4 - ($3 + $4) * 0.03) * 1024 }') ${FILL}`), 'Not filled')
    await until('Kubernetes to see it', 90, () => kubectl(['get', 'node', second.name, '-o', 'jsonpath={.status.conditions[?(@.type=="DiskPressure")].status}']).out === 'True')
    apply([onMachines(asking('comes-late', 64), [second.name])])
    await waiting('comes-late', 'disk')
    await new Promise(r => setTimeout(r, 45_000))
    expect(read('works-on').status?.phase).toBe('Running')
    expect(read('comes-late').spec?.nodeName).toBeUndefined()
    await markDisk(hostOf(second), second.name, '/', true)
    expect(await machinesWithRoom(api, first.name, asking('x', 64))).toEqual([])
  }, 300_000)
})
