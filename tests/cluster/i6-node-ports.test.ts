/**
 * I6: a port Kubernetes publishes on the machines (a NodePort) is out of reach, from a pod and from another machine
 * (ADR-0241). Two guards close it, and each is proved with the other absent: how K3s is started, and the firewall.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { apply, first, kubectl, machineReaches, machines, must, reaches, removeNamespaces, second, startPods, until } from './harness'
import { firewall, refuses, without } from './harness/guards'
import { k3sSettings } from './harness/k3sSettings'
import { answering } from './harness/pods'
import { namespaceOf } from './harness/site'

const NAMESPACE = 'i6-open'
const probe = { namespace: NAMESPACE, name: 'probe' }
let service = ''
let port = 0

const SETTINGS = '--kube-proxy-arg='

const from = { 'a pod': (host: string) => reaches(probe, { host, port }), 'another machine': (host: string) => machineReaches(host === first.address ? second : first, { host, port }) }
/** With one machine there is no other to ask from. */
const asked = (Object.keys(from) as (keyof typeof from)[]).filter(who => who === 'a pod' || first !== second)
const open = (who: keyof typeof from) => machines.filter(m => from[who](m.address)).map(m => m.name)

beforeAll(() => {
  apply([
    namespaceOf(NAMESPACE),
    { apiVersion: 'v1', kind: 'Service', metadata: { namespace: NAMESPACE, name: 'published' }, spec: { type: 'NodePort', selector: { app: 'published' }, ports: [{ port: 8080 }] } },
  ])
  startPods([{ namespace: NAMESPACE, name: 'probe', on: first }, { namespace: NAMESPACE, name: 'published', on: second, script: answering(8080) }])
  service = must(kubectl(['-n', NAMESPACE, 'get', 'service', 'published', '-o', 'jsonpath={.spec.clusterIP}']), 'No service')
  port = Number(must(kubectl(['-n', NAMESPACE, 'get', 'service', 'published', '-o', 'jsonpath={.spec.ports[0].nodePort}']), 'No port'))
})
afterAll(async () => {
  await k3sSettings(SETTINGS, true)
  removeNamespaces(NAMESPACE)
})

describe("K3s's own settings, with no firewall", () => {
  beforeAll(async () => {
    firewall(false)
    if (without('kube-proxy-settings')) await k3sSettings(SETTINGS, false)
    await until('the service to answer', 60, () => reaches(probe, { host: service, port: 8080 }))
  })
  test('the service answers inside the cluster', () => expect(reaches(probe, { host: service, port: 8080 })).toBe(true))
  for (const who of asked) {
    refuses('kube-proxy-settings', `${who} reaches the port on no machine`, () => expect(open(who)).toEqual([]))
  }
})

describe('the firewall, with K3s started as it is by default', () => {
  beforeAll(async () => {
    await k3sSettings(SETTINGS, false)
    firewall(true)
    // K3s writes the service's rules again after its restart.
    await until('the service to answer', 60, () => reaches(probe, { host: service, port: 8080 }))
  })
  test('the service answers inside the cluster', () => expect(reaches(probe, { host: service, port: 8080 })).toBe(true))
  for (const who of asked) {
    refuses('firewall', `${who} reaches the port on no machine`, () => expect(open(who)).toEqual([]))
  }
})
