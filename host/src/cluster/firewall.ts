/**
 * The firewall of a machine in a Site's cluster (ADR-0241), set when the machine joins. It keeps what runs in the
 * cluster off the machines, and everything but the Site's own machines off the ports K3s opens. Kubernetes' network
 * policies stand beside it: they say what each pod may reach, and this holds whatever a policy says or leaves out.
 *
 * Like the agent protections (protections/rules.ts), the rules live in an nftables table of their own, replaced whole
 * in one transaction. They judge a pod by the interface its traffic arrives on, never by the address it claims.
 *
 * - `machine-ports`: from a pod, every address of this machine and of the Site's others, on every port. The one thing
 *   let through is the Kubernetes API by its service address, which the cluster's own parts use; a network policy
 *   keeps runs and Computers from it. A pod has no IPv6 route, so its IPv6 traffic, which could reach a machine only
 *   by a link-local address, is dropped whole.
 * - `metadata-address`: from a pod, the cloud providers' metadata addresses.
 * - `published-ports`: a connection to a machine's address that Kubernetes would redirect to a pod (a NodePort, a host
 *   port, an external address), whoever asks. Nothing of the cluster is published that way.
 * - `cluster-ports`: the Kubernetes API, the kubelet and WireGuard, from anything but the Site's own machines.
 */
import { ADDRESS_BLOCKS, CLUSTER_PORTS, METADATA_ADDRESSES } from '@agenthix/core'
import { isIpv4 } from '../protections/rules'
import { POD_BRIDGE, POD_TUNNEL } from './k3s'

/** Before Kubernetes redirects a connection (nftables' dstnat, -100), and after connection tracking (-200). */
const BEFORE_REDIRECTION = -150

export const clusterTableFor = (namespace: string): string => `${namespace.replace(/[^a-z0-9]/g, '_')}_cluster`

export type ClusterFirewall = {
  namespace: string
  /** Every machine of the Site, this one included, by the address the others reach it on. */
  machines: string[]
}

export function clusterFirewallScript({ namespace, machines }: ClusterFirewall): string {
  if (!machines.length) throw new Error('A cluster has at least one machine.')
  for (const m of machines) if (!isIpv4(m)) throw new Error(`${m} is not an IPv4 address.`)
  const table = clusterTableFor(namespace)
  const fromPods = `iifname { "${POD_BRIDGE}", "${POD_TUNNEL}" }`
  const members = `{ ${machines.join(', ')} }`
  const { pods, services } = { pods: ADDRESS_BLOCKS.clusterPods, services: ADDRESS_BLOCKS.clusterServices }
  return [
    `table inet ${table}`,
    `delete table inet ${table}`,
    `table inet ${table} {`,
    '\tchain prerouting {',
    `\t\ttype filter hook prerouting priority ${BEFORE_REDIRECTION}; policy accept;`,
    `\t\t${fromPods} meta nfproto ipv6 drop comment "machine-ports"`,
    // The answers to what a machine asked a pod: health checks, and calls to the cluster's own services.
    `\t\t${fromPods} ct state established,related accept`,
    `\t\t${fromPods} ip daddr { ${METADATA_ADDRESSES.join(', ')} } drop comment "metadata-address"`,
    `\t\t${fromPods} fib daddr type local drop comment "machine-ports"`,
    `\t\t${fromPods} ip daddr ${members} drop comment "machine-ports"`,
    '\t}',
    '\tchain input {',
    '\t\ttype filter hook input priority -10; policy accept;',
    '\t\tct state established,related accept',
    `\t\t${fromPods} ct status dnat ct original ip daddr ${services} tcp dport ${CLUSTER_PORTS.kubernetesApi} accept`,
    `\t\t${fromPods} drop comment "machine-ports"`,
    '\t\tiifname "lo" accept',
    `\t\tip saddr ${members} accept`,
    `\t\ttcp dport { ${CLUSTER_PORTS.kubernetesApi}, ${CLUSTER_PORTS.kubelet} } drop comment "cluster-ports"`,
    `\t\tudp dport ${CLUSTER_PORTS.wireGuard} drop comment "cluster-ports"`,
    '\t}',
    '\tchain forward {',
    '\t\ttype filter hook forward priority -10; policy accept;',
    `\t\tct direction original ct status dnat ip daddr ${pods} ct original ip daddr != ${services} drop comment "published-ports"`,
    '\t}',
    '}',
    '',
  ].join('\n')
}
