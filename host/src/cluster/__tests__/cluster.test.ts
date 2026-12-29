import { describe, expect, it } from 'vitest'
import { ADDRESS_BLOCKS, CLUSTER_PORTS } from '@agenthix/core'
import { clusterFirewallScript, clusterTableFor } from '../firewall'
import { kernelRefusal, processorRefusal } from '../joinCheck'
import { agentArgs, serverArgs } from '../k3s'
import { KUBEVIRT_SETTINGS } from '../kubevirt'
import { K3S, KUBEVIRT } from '../pins'

describe('what a cluster is made of @SC-2619', () => {
  it('fixes every KubeVirt image to its content, on the one version', () => {
    for (const [setting, ref] of Object.entries(KUBEVIRT.images)) {
      expect(ref, setting).toMatch(new RegExp(`^quay\\.io/kubevirt/[a-z-]+:${KUBEVIRT.version.replaceAll('.', '\\.')}@sha256:[0-9a-f]{64}$`))
    }
  })
  it('fixes every download by its checksum', () => {
    const sums = [K3S.installScript, ...Object.values(K3S.arm64), ...Object.values(K3S.amd64), ...Object.values(KUBEVIRT.manifests)]
    for (const sum of sums) expect(sum).toMatch(/^[0-9a-f]{64}$/)
    expect(new Set(sums).size).toBe(sums.length)
  })
})

it("gives a Computer's pod a system call filter, without which its namespace refuses it", () => {
  expect(KUBEVIRT_SETTINGS.spec.configuration.seccompConfiguration.virtualMachineInstanceProfile.customProfile.runtimeDefaultProfile).toBe(true)
})

describe('how K3s is started @SC-2619', () => {
  const numbers = { pods: ADDRESS_BLOCKS.clusterPods, services: ADDRESS_BLOCKS.clusterServices, apiPort: CLUSTER_PORTS.kubernetesApi }
  const server = serverArgs({ name: 'one', address: '192.0.2.1', memoryBytes: 8 * 1024 ** 3 }, numbers)
  const agent = agentArgs({ name: 'two', address: '192.0.2.2', memoryBytes: 8 * 1024 ** 3 }, { address: '192.0.2.1', apiPort: numbers.apiPort }, '/etc/k3s/token')

  it('closes NodePorts on every machine', () => {
    for (const args of [server, agent]) {
      expect(args).toContain('--kube-proxy-arg=nodeport-addresses=127.0.0.0/8')
      expect(args).toContain('--kube-proxy-arg=iptables-localhost-nodeports=false')
    }
  })
  it('limits the processes of each pod, and keeps some for the machine', () => {
    for (const args of [server, agent]) {
      expect(args).toContain('--kubelet-arg=pod-max-pids=4096')
      expect(args.join(' ')).toContain('--kubelet-arg=system-reserved=pid=2048,')
    }
  })
  it('keeps memory for what Kubernetes does not count, more on the first machine, and never more than half', () => {
    expect(server).toContain('--kubelet-arg=system-reserved=pid=2048,memory=2048Mi')
    expect(agent).toContain('--kubelet-arg=system-reserved=pid=2048,memory=768Mi')
    const small = serverArgs({ name: 'one', address: '192.0.2.1', memoryBytes: 2 * 1024 ** 3 }, numbers)
    expect(small).toContain('--kubelet-arg=system-reserved=pid=2048,memory=1024Mi')
  })
  it('encrypts traffic between machines and leaves out what publishes ports or host paths', () => {
    expect(server).toEqual(expect.arrayContaining(['--flannel-backend=wireguard-native', '--disable=servicelb', '--disable=traefik', '--disable=local-storage']))
  })
  it('names the token file, never a token', () => {
    expect(agent).toContain('--token-file=/etc/k3s/token')
    expect(agent.filter(a => a.startsWith('--token='))).toEqual([])
  })
})

describe("the machine's firewall @SC-2620", () => {
  const script = clusterFirewallScript({ namespace: 'agenthix-test', machines: ['192.0.2.1', '192.0.2.2'] })
  const line = (text: string) => script.split('\n').findIndex(l => l.includes(text))

  it('replaces its own table and touches no other', () => {
    expect(clusterTableFor('agenthix-test')).toBe('agenthix_test_cluster')
    expect(script.match(/table inet \S+/g)!.every(t => t === 'table inet agenthix_test_cluster')).toBe(true)
  })
  it('judges a pod before Kubernetes redirects it, and lets the answers to the machine through first', () => {
    expect(script).toContain('hook prerouting priority -150')
    expect(line('ct state established,related accept')).toBeLessThan(line('metadata-address'))
  })
  it("drops a pod's traffic to every machine of the Site", () => {
    expect(script).toContain('ip daddr { 192.0.2.1, 192.0.2.2 } drop comment "machine-ports"')
    expect(script).toContain('fib daddr type local drop')
  })
  it('refuses an address that could carry a rule of its own, and a Site of no machine', () => {
    expect(() => clusterFirewallScript({ namespace: 'a', machines: ['192.0.2.1 } accept; #'] })).toThrow('is not an IPv4 address')
    expect(() => clusterFirewallScript({ namespace: 'a', machines: [] })).toThrow('at least one machine')
  })
})

describe('joining, by kernel @SC-2623', () => {
  it.each(['6.12.0', '6.12.0-13-generic', '6.17.1', '7.0.0-38-generic'])('takes %s', release => expect(kernelRefusal(release)).toBeNull())
  it.each(['6.11.9', '6.8.0-90-generic', '5.15.0'])('refuses %s, saying what it needs', release => {
    expect(kernelRefusal(release)).toMatch(/needs Linux 6\.12 or later/)
  })
  it('refuses a version it can not read', () => expect(kernelRefusal('unknown')).toContain('could not be read'))
})

describe('the processor a machine must have to join a Site @SC-2623', () => {
  it('takes one of the same type', () => expect(processorRefusal('aarch64', 'aarch64')).toBeNull())
  it('refuses another type, naming both and the other way', () => {
    expect(processorRefusal('aarch64', 'x86_64')).toMatch(/is ARM, 64-bit, and the Site's machines are x86-64\..*a Site of its own/)
  })
})
