/**
 * I1: a run reaches none of the installation's own Docker networks on its machine, which the cluster's pods can be let
 * into: hq's link network is, for the Site (host/src/compose/projects.ts). The machine's firewall does not stand behind
 * this one, so what keeps a run out is its network policy's exception alone.
 */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { ADDRESS_BLOCKS } from '@agenthix/core'
import { boundaryManifests, onceManifests } from '../../site/src/agents/cluster/boundary'
import { apply, first, machineReaches, machines, must, reaches, removeNamespaces, run, startPods, until } from './harness'
import { firewall, refuses, without } from './harness/guards'
import { namespaceOf, siteEndpoints } from './harness/site'

const [SITE, RUNS, STEP, PROXY] = ['i1n-site', 'i1n-runs', 'i1n-step', 'i1n-proxy']
const NETWORK = ADDRESS_BLOCKS.installationNetworks.replace(/\.0\.0\/16$/, '.249')
const inside = { host: `${NETWORK}.2`, port: 8080 }
const remove = 'systemctl stop installation-network 2>/dev/null; ip netns del installation 2>/dev/null; ip link del inst0 2>/dev/null; true'

/** Manifests without the exception, when it is the guard left out. */
const asRuled = (items: object[]): object[] => (without('installation-networks')
  ? JSON.parse(JSON.stringify(items), (k, v: unknown) => (k === 'except' ? (v as string[]).filter(r => r !== ADDRESS_BLOCKS.installationNetworks) : v)) as object[]
  : items)

beforeAll(async () => {
  firewall(true)
  // What a Docker network is to a pod: another network of the machine, behind an interface of its own.
  must(run(first, `${remove}
    ip netns add installation && ip link add inst0 type veth peer name eth0 netns installation
    ip addr add ${NETWORK}.1/24 dev inst0 && ip link set inst0 up
    ip -n installation addr add ${NETWORK}.2/24 dev eth0 && ip -n installation link set eth0 up && ip -n installation route add default via ${NETWORK}.1
    systemd-run --quiet --collect --unit=installation-network ip netns exec installation python3 -m http.server ${inside.port}`), 'No network')
  const addresses = machines.map(m => m.address)
  apply([namespaceOf(SITE), ...asRuled([
    ...boundaryManifests({ name: RUNS, site: siteEndpoints(SITE), machines: addresses }),
    ...onceManifests(STEP, { kind: 'outside' }, addresses),
    ...onceManifests(PROXY, { kind: 'proxy', network: 'i1n', address: '10.0.0.8', wayOut: 'none' }, addresses),
  ])])
  startPods([SITE, RUNS, STEP, PROXY].map(namespace => ({ namespace, name: 'probe', on: first })))
  await until('The network answering', 20, () => machineReaches(first, inside))
})
afterAll(() => {
  removeNamespaces(SITE, RUNS, STEP, PROXY)
  run(first, remove)
})

test("the Site's own pod reaches it, through the machine's firewall", () => {
  expect(reaches({ namespace: SITE, name: 'probe' }, inside)).toBe(true)
})
for (const [who, namespace] of [['a run', RUNS], ['a command with the internet', STEP], ["a workflow's proxy", PROXY]] as const) {
  refuses('installation-networks', `${who} does not reach it`, () => {
    expect(reaches({ namespace, name: 'probe' }, inside)).toBe(false)
  })
}
