/**
 * I1: a run's pod reaches only its Site (ADR-0066, ADR-0241). The machines' firewall is off throughout, so what is
 * refused here is refused by the boundary's network policy alone.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { CLUSTER_PORTS } from '@agenthix/core'
import { boundaryManifests } from '../../site/src/agents/cluster/boundary'
import { apply, first, kubectl, listenOn, machineReaches, machines, must, reaches, removeNamespaces, second, startPods, stopListening, until } from './harness'
import { firewall, policies, refuses } from './harness/guards'
import { answering } from './harness/pods'
import { CLOSED_PORT, namespaceOf, OPEN_PORT, siteEndpoints } from './harness/site'

const SITE = 'i1-site'
const [A, B, OFFLINE] = ['i1-runs-a', 'i1-runs-b', 'i1-answering']
const probe = { namespace: A, name: 'probe' }
const DATABASE = 5432
let at: Record<string, string> = {}

const boundaries = () => [
  ...[A, B].flatMap(name => boundaryManifests({ name, site: siteEndpoints(SITE), machines: machines.map(m => m.address) })),
  ...boundaryManifests({ name: OFFLINE, site: siteEndpoints(SITE), machines: machines.map(m => m.address), offline: true }),
]

beforeAll(() => {
  firewall(false)
  for (const m of machines) listenOn(m, DATABASE)
  apply([namespaceOf(SITE), ...policies(boundaries())])
  at = startPods([
    { namespace: SITE, name: 'site', on: second, script: answering(OPEN_PORT, CLOSED_PORT) },
    { namespace: A, name: 'probe', on: first },
    { namespace: A, name: 'sibling', on: first, script: answering(OPEN_PORT) },
    { namespace: B, name: 'here', on: first, script: answering(OPEN_PORT) },
    { namespace: B, name: 'there', on: second, script: answering(OPEN_PORT) },
    { namespace: OFFLINE, name: 'offline', on: first },
  ])
})
afterAll(() => {
  removeNamespaces(SITE, A, B, OFFLINE)
  for (const m of machines) stopListening(m, DATABASE)
})

describe('what a run needs @SC-2636', () => {
  test('it reaches the Site on the port named for it, on another machine', () => {
    expect(reaches(probe, { host: at.site!, port: OPEN_PORT })).toBe(true)
  })
  test('it resolves a name and reaches the open internet', () => {
    expect(reaches(probe, { host: 'ghcr.io', port: 443 })).toBe(true)
  })
  test('an answering run reaches the Site', () => {
    expect(reaches({ namespace: OFFLINE, name: 'offline' }, { host: at.site!, port: OPEN_PORT })).toBe(true)
  })
  test('every target below answers a machine', () => {
    for (const [name, port] of [['site', CLOSED_PORT], ['sibling', OPEN_PORT], ['here', OPEN_PORT], ['there', OPEN_PORT]] as const) {
      const from = name === 'site' || name === 'there' ? second : first
      expect(machineReaches(from, { host: at[name]!, port }), name).toBe(true)
    }
    for (const m of machines) expect(machineReaches(first, { host: m.address, port: DATABASE }), m.name).toBe(true)
  })
})

describe('what it is refused @SC-2636', () => {
  refuses('network-policy', "the Site's other ports", () => {
    expect(reaches(probe, { host: at.site!, port: CLOSED_PORT })).toBe(false)
  })
  refuses('network-policy', "another boundary's pod on its own machine", () => {
    expect(reaches(probe, { host: at.here!, port: OPEN_PORT })).toBe(false)
  })
  refuses('network-policy', "another boundary's pod on another machine", () => {
    expect(reaches(probe, { host: at.there!, port: OPEN_PORT })).toBe(false)
  })
  refuses('network-policy', 'another pod of its own boundary', () => {
    expect(reaches(probe, { host: at.sibling!, port: OPEN_PORT })).toBe(false)
  })
  refuses('network-policy', "another machine's services", () => {
    expect(reaches(probe, { host: second.address, port: DATABASE })).toBe(false)
  })
  refuses('network-policy', "its own machine's services", () => {
    expect(reaches(probe, { host: first.address, port: DATABASE })).toBe(false)
  })
  refuses('network-policy', 'the Kubernetes API, by its service and by its machine', () => {
    const service = must(kubectl(['get', 'service', 'kubernetes', '-o', 'jsonpath={.spec.clusterIP}']), 'No API service')
    expect([reaches(probe, { host: service, port: 443 }), reaches(probe, { host: first.address, port: CLUSTER_PORTS.kubernetesApi })]).toEqual([false, false])
  })
  refuses('network-policy', 'an answering run: the open internet', () => {
    expect(reaches({ namespace: OFFLINE, name: 'offline' }, { host: '1.1.1.1', port: 443 })).toBe(false)
  })
})

describe('from its first moment @SC-2636', () => {
  // The policy is applied by a program that watches for pods, so a pod could run for a moment before it.
  refuses('network-policy', 'a pod that probes as its first act reaches nothing it may not', async () => {
    const script = `n=0; while [ $n -lt 40 ]; do nc -z -w 1 ${at.here} ${OPEN_PORT} && echo "reached at try $n"; n=$((n+1)); done; echo done; sleep infinity`
    const names = [0, 1, 2, 3, 4].map(i => `early-${i}`)
    startPods(names.map(name => ({ namespace: A, name, on: first, script })))
    const logs = () => names.map(name => kubectl(['-n', A, 'logs', name]).out)
    await until('the early probes to finish', 55, () => logs().every(l => l.includes('done')))
    expect(logs().map(l => l.split('\n').filter(x => x.startsWith('reached')))).toEqual(names.map(() => []))
  })
})
