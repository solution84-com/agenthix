/**
 * I5: a pod can't reach a machine's own ports (ADR-0241). The probing pod has no network policy, so what is refused
 * here is refused by the machines' firewall alone.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { CLUSTER_PORTS } from '@agenthix/core'
import { apply, first, kubectl, listenOn, machineReaches, machines, must, reaches, removeNamespaces, run, second, startPods, stopListening } from './harness'
import { firewall, refuses } from './harness/guards'
import { answering } from './harness/pods'
import { namespaceOf } from './harness/site'

const NAMESPACE = 'i5-open'
const probe = { namespace: NAMESPACE, name: 'probe' }
const SSH = 22
const DATABASE = 5432
let at: Record<string, string> = {}

beforeAll(() => {
  firewall(true)
  for (const m of machines) listenOn(m, DATABASE)
  apply([namespaceOf(NAMESPACE)])
  at = startPods([{ namespace: NAMESPACE, name: 'probe', on: first }, { namespace: NAMESPACE, name: 'there', on: second, script: answering(8080) }])
})
afterAll(() => {
  removeNamespaces(NAMESPACE)
  for (const m of machines) stopListening(m, DATABASE)
})

describe('the firewall leaves the cluster working @SC-2620', () => {
  test('a pod reaches one on another machine, resolves names and reaches the internet', () => {
    expect(reaches(probe, { host: at.there!, port: 8080 })).toBe(true)
    expect(reaches(probe, { host: 'ghcr.io', port: 443 })).toBe(true)
  })
  test("a pod with no policy reaches the Kubernetes API by its service, as the cluster's own parts must", () => {
    const service = must(kubectl(['get', 'service', 'kubernetes', '-o', 'jsonpath={.spec.clusterIP}']), 'No API service')
    expect(reaches(probe, { host: service, port: 443 })).toBe(true)
  })
  test('both machines stay ready, and each target below answers a machine', () => {
    for (const m of machines) for (const port of [SSH, DATABASE, CLUSTER_PORTS.kubelet]) expect(machineReaches(first, { host: m.address, port }), `${m.name}:${port}`).toBe(true)
    expect(kubectl(['wait', '--for=condition=Ready', 'nodes', '--all', '--timeout=20s']).ok).toBe(true)
  })
})

describe('a pod is refused @SC-2620', () => {
  for (const [whose, machine] of [["its own machine's", first], ["another machine's", second]] as const) {
    for (const [what, port] of [['SSH', SSH], ['database', DATABASE], ['kubelet', CLUSTER_PORTS.kubelet]] as const) {
      refuses('firewall', `${whose} ${what} port`, () => expect(reaches(probe, { host: machine.address, port })).toBe(false))
    }
  }
  refuses('firewall', "its own machine's SSH port by the pod network's gateway", () => {
    const gateway = must(run(first, "ip -4 -o addr show cni0 | awk '{print $4}' | cut -d/ -f1"), 'No bridge')
    expect(reaches(probe, { host: gateway, port: SSH })).toBe(false)
  })
  refuses('firewall', 'the Kubernetes API by its machine', () => {
    expect(reaches(probe, { host: first.address, port: CLUSTER_PORTS.kubernetesApi })).toBe(false)
  })
  refuses('firewall', "its own machine's SSH port by the bridge's link-local IPv6 address", () => {
    const bridge = must(run(first, "ip -6 -o addr show cni0 scope link | awk '{print $4}' | cut -d/ -f1"), 'No link-local address')
    expect(reaches(probe, { host: `${bridge}%eth0`, port: SSH })).toBe(false)
  })
})
