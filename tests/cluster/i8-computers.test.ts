/**
 * I8: a Computer, which is a virtual machine in a pod, reaches only its relay and the open internet (ADR-0241). The
 * Computer probes from inside its own system, round after round, and reports each round to its relay, which is how a
 * real one talks to its Site. The network policy and the firewall are each proved with the other absent.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { CLUSTER_PORTS } from '@agenthix/core'
import { computerManifests } from '../../site/src/agents/cluster/boundary'
import { apply, first, kubectl, listenOn, machineReaches, machines, must, outsider, removeNamespaces, second, startPods, stopListening, until, type Machine } from './harness'
import { firewall, policies, refuses } from './harness/guards'
import { answering } from './harness/pods'
import { CLOSED_PORT, namespaceOf, OPEN_PORT, siteEndpoints } from './harness/site'

const [SITE, RUNS, MINE, OTHER] = ['i8-site', 'i8-runs', 'i8-computer', 'i8-other']
/** Ubuntu 24.04 as a virtual machine's disk, fixed by digest. */
const DISK = 'quay.io/containerdisks/ubuntu:24.04@sha256:4c3c2730d1039033e9d1a53614e4a7b1af765ba0392c6862020e95fb20900de1'
const HQ = 3000
const SSH = 22
/** Beside the Site's machines: another device of their network, and the address their router has on the internet. */
const [DEVICE, ROUTER] = ['192.168.77.7', '198.51.100.9']
let gone = () => {}

const computer = (namespace: string, on: Machine, script: string) => ({
  apiVersion: 'kubevirt.io/v1', kind: 'VirtualMachineInstance', metadata: { namespace, name: 'computer' },
  spec: {
    nodeSelector: { 'kubernetes.io/hostname': on.name },
    terminationGracePeriodSeconds: 0,
    domain: {
      cpu: { cores: 1 }, memory: { guest: '1Gi' },
      devices: { disks: [{ name: 'root', disk: { bus: 'virtio' } }, { name: 'start', disk: { bus: 'virtio' } }], interfaces: [{ name: 'default', masquerade: {} }] },
    },
    networks: [{ name: 'default', pod: {} }],
    volumes: [
      { name: 'root', containerDisk: { image: DISK } },
      { name: 'start', cloudInitNoCloud: { userData: `#!/bin/bash\n${script}\n` } },
    ],
  },
})

/** Waits for something a Computer does; if it never comes, says how far its system started. */
async function untilComputer(what: string, namespace: string, test: () => boolean) {
  try {
    await until(what, 400, test)
  } catch (err) {
    const say = (...args: string[]) => kubectl(['-n', namespace, ...args]).out
    throw new Error(`${(err as Error).message}\n${say('get', 'vmi,pods')}\n${say('get', 'events', '--field-selector', 'type=Warning')}\n${say('logs', '-l', 'kubevirt.io=virt-launcher', '-c', 'guest-console-log', '--tail=25')}`)
  }
}

let targets: Record<string, { host: string; port: number }> = {}

const probing = (relay: string) => `
while true; do
  round="round"
  while read -r name host port; do
    if timeout 2 bash -c "</dev/tcp/$host/$port" 2>/dev/null; then round="$round $name=reached"; else round="$round $name=refused"; fi
  done <<'TARGETS'
${Object.entries(targets).map(([name, t]) => `${name} ${t.host} ${t.port}`).join('\n')}
TARGETS
  timeout 3 bash -c "echo '$round' > /dev/tcp/${relay}/${OPEN_PORT}" 2>/dev/null
  sleep 1
done`

const rounds = () => kubectl(['-n', SITE, 'exec', 'relay', '--', 'cat', '/tmp/rounds']).out.split('\n').filter(l => l.startsWith('round '))

/** A round that began after now, as what each target answered. */
async function round(): Promise<Record<string, string>> {
  const before = rounds().length
  // The round under way may have begun before what a test just changed.
  await until('the Computer to report', 120, () => rounds().length >= before + 2)
  return Object.fromEntries(rounds().at(-1)!.split(' ').slice(1).map(p => p.split('=') as [string, string]))
}

const mine = () => computerManifests({ name: MINE, relay: siteEndpoints(SITE), closed: [...machines.map(m => m.address), ROUTER] })

beforeAll(async () => {
  firewall(false)
  for (const m of machines) listenOn(m, HQ)
  gone = outsider([DEVICE, ROUTER], 80)
  // The run and the other Computer have no policy, which would refuse this Computer whatever its own policy says.
  apply([namespaceOf(SITE), namespaceOf(RUNS), namespaceOf(OTHER), ...policies(mine())])
  const at = startPods([
    { namespace: SITE, name: 'relay', on: first, labels: { app: 'site' }, script: `touch /tmp/rounds; nc -lk -p ${CLOSED_PORT} -e echo hello & nc -lk -p ${OPEN_PORT} -e sh -c 'cat >> /tmp/rounds'` },
    { namespace: RUNS, name: 'run', on: second, script: answering(OPEN_PORT) },
  ])
  apply([computer(OTHER, second, `passwd -l root; systemctl enable --now ssh`)])
  const address = (namespace: string) => kubectl(['-n', namespace, 'get', 'vmi', 'computer', '-o', 'jsonpath={.status.interfaces[0].ipAddress}']).out
  await untilComputer('the other Computer to answer', OTHER, () => /^10\./.test(address(OTHER)) && machineReaches(second, { host: address(OTHER), port: SSH }))
  targets = {
    internet: { host: 'ghcr.io', port: 443 },
    sitePort: { host: at.relay!, port: CLOSED_PORT },
    run: { host: at.run!, port: OPEN_PORT },
    otherComputer: { host: address(OTHER), port: SSH },
    hqHere: { host: first.address, port: HQ },
    hqThere: { host: second.address, port: HQ },
    sshHere: { host: first.address, port: SSH },
    sshThere: { host: second.address, port: SSH },
    kubernetes: { host: first.address, port: CLUSTER_PORTS.kubernetesApi },
    device: { host: DEVICE, port: 80 },
    router: { host: ROUTER, port: 80 },
  }
  apply([computer(MINE, first, probing(at.relay!))])
  await untilComputer('the Computer to report its first round', MINE, () => rounds().length > 0)
})
afterAll(() => {
  removeNamespaces(MINE, OTHER, RUNS, SITE)
  for (const m of machines) stopListening(m, HQ)
  gone()
})

const MACHINES_OWN = ['hqHere', 'hqThere', 'sshHere', 'sshThere', 'kubernetes']

test('every target answers a machine @SC-2640', () => {
  for (const [name, t] of Object.entries(targets)) expect(machineReaches(name === 'run' || name === 'otherComputer' ? second : first, t), name).toBe(true)
})

test('its virtual machine runs behind the system call filter @SC-2640', () => {
  const pod = must(kubectl(['-n', MINE, 'get', 'pod', '-l', 'kubevirt.io=virt-launcher', '-o', 'name']), 'No pod for the Computer').trim()
  // The pod's first process: the virtual machine's own has a filter of its own, whatever the pod's is.
  const status = must(kubectl(['-n', MINE, 'exec', pod, '-c', 'compute', '--', 'cat', '/proc/1/status']), 'Not read')
  expect(status).toMatch(/^Seccomp:\s+2$/m)
})

describe("by its network policy, with no firewall @SC-2640", () => {
  let said: Record<string, string> = {}
  beforeAll(async () => { said = await round() })
  test('it reaches its relay, which has its report, and the open internet', () => expect(said.internet).toBe('reached'))
  const names = { sitePort: "the Site's other ports", run: "a run's pod", otherComputer: 'another Computer', hqHere: "hq's port on its own machine", hqThere: "hq's port on another machine", sshHere: "its own machine's SSH", sshThere: "another machine's SSH", kubernetes: 'the Kubernetes API', device: 'another device of their network', router: "their router's public address" }
  for (const [target, name] of Object.entries(names)) refuses('network-policy', `it is refused ${name}`, () => expect(said[target]).toBe('refused'))
})

describe("by the machines' firewall, with no policy @SC-2640", () => {
  let said: Record<string, string> = {}
  beforeAll(async () => {
    kubectl(['-n', MINE, 'delete', 'networkpolicy', '--all'])
    firewall(true)
    said = await round()
  })
  test('without a policy it reaches the rest of the cluster, so the firewall alone is tested', () => {
    expect([said.sitePort, said.internet, said.device, said.router]).toEqual(['reached', 'reached', 'reached', 'reached'])
  })
  refuses('firewall', "it is refused every port of the machines' own", () => {
    expect(MACHINES_OWN.filter(t => said[t] !== 'refused')).toEqual([])
  })
})
