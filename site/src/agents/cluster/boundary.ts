/**
 * The namespace and network rules of one storage boundary's pods on a Site's cluster (ADR-0241): what ADR-0066's
 * private network per boundary is on Kubernetes. Plain objects, sent to the Kubernetes API as JSON.
 *
 * Nothing reaches a run's pod, another pod of the same boundary included. It reaches the cluster's name server, the
 * Site's endpoints on the ports named, and addresses outside the cluster except the Site's machines and the cloud
 * providers' metadata services. An answering run, which resolves and reaches nothing outside, gets the Site alone.
 */
import { createHash } from 'node:crypto'
import { BlockList } from 'node:net'
import { ADDRESS_BLOCKS, METADATA_ADDRESSES, NOT_PUBLIC, RESTRICTED_NAMESPACE_LABELS } from '@agenthix/core'
import type { OnceNetwork } from '../runtime/containers/openOnce'
import type { SiteEndpoints } from './place'

const NOT_PUBLIC_LIST = new BlockList()
for (const range of NOT_PUBLIC) {
  const [address, prefix] = range.split('/')
  NOT_PUBLIC_LIST.addSubnet(address!, Number(prefix))
}

type Rule = { to: object[]; ports?: { protocol: 'TCP' | 'UDP'; port: number }[] }

const inNamespace = (name: string) => ({ matchLabels: { 'kubernetes.io/metadata.name': name } })
const cidr = (address: string) => (address.includes('/') ? address : `${address}/32`)

const NAME_SERVER: Rule = {
  to: [{ namespaceSelector: inNamespace('kube-system'), podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } } }],
  ports: [{ protocol: 'UDP', port: 53 }, { protocol: 'TCP', port: 53 }],
}

const endpoints = (site: SiteEndpoints): Rule => ({
  to: [{ namespaceSelector: inNamespace(site.namespace), podSelector: { matchLabels: site.labels } }],
  ports: site.ports.map(port => ({ protocol: 'TCP', port })),
})

const everywhereExcept = (ranges: readonly string[]): Rule => ({
  to: [{ ipBlock: { cidr: '0.0.0.0/0', except: ranges.map(cidr) } }],
})

/** Anywhere but the cluster, its machines and hq's own networks on one of them, which the cluster can route to. */
const outsideOnly = (machines: string[]) => everywhereExcept([
  ADDRESS_BLOCKS.clusterPods, ADDRESS_BLOCKS.clusterServices, ADDRESS_BLOCKS.installationNetworks, ...METADATA_ADDRESSES, ...machines,
])

const namespace = (name: string, labels: Record<string, string>) => ({
  apiVersion: 'v1', kind: 'Namespace', metadata: { name, labels: { ...RESTRICTED_NAMESPACE_LABELS, ...labels } },
})

/** Every pod of the namespace: nothing in, and out only by `egress`. */
const policy = (name: string, egress: Rule[], ingress: { from: object[] }[] = []) => ({
  apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { name: 'only', namespace: name },
  spec: { podSelector: {}, policyTypes: ['Ingress', 'Egress'], ingress, egress },
})

export type Boundary = {
  name: string
  site: SiteEndpoints
  /** The addresses of the Site's machines. */
  machines: string[]
  /** An answering run's: no name outside is resolved and nothing outside is reached. */
  offline?: boolean
}

export function boundaryManifests({ name, site, machines, offline = false }: Boundary): object[] {
  const out = offline
    ? [endpoints(site)]
    : [NAME_SERVER, endpoints(site), outsideOnly(machines)]
  return [namespace(name, { 'agenthix.io/kind': 'runs' }), policy(name, out)]
}

/** Marks the namespaces that go with their one command. */
export const ONCE_LABEL = 'agenthix.io/once'
/** Which workflow run's network a step, or its proxy, is on. */
const RUN_NETWORK = 'agenthix.io/run-network'
const RUN_PROXY = 'agenthix.io/run-proxy'
const labelValue = (network: string) => createHash('sha256').update(network).digest('hex').slice(0, 40)

/**
 * The namespace of a container that runs one command. A step with a proxy reaches that proxy and nothing else, the
 * name server included; the proxy is reached by its own run's steps alone.
 */
export function onceManifests(name: string, network: OnceNetwork, machines: string[], also: Record<string, string> = {}): object[] {
  const outside = () => [NAME_SERVER, outsideOnly(machines)]
  const made = (labels: Record<string, string>, egress: Rule[], ingress?: { from: object[] }[]) =>
    [namespace(name, { 'agenthix.io/kind': 'runs', [ONCE_LABEL]: 'true', ...also, ...labels }), policy(name, egress, ingress)]
  switch (network.kind) {
    case 'none': return made({}, [])
    case 'outside': return made({}, outside())
    case 'proxied': {
      const its = labelValue(network.network)
      return made({ [RUN_NETWORK]: its }, [{ to: [{ namespaceSelector: { matchLabels: { [RUN_PROXY]: its } } }] }])
    }
    case 'proxy': {
      const its = labelValue(network.network)
      return made({ [RUN_PROXY]: its }, outside(), [{ from: [{ namespaceSelector: { matchLabels: { [RUN_NETWORK]: its } } }] }])
    }
  }
}

export type ComputerBoundary = {
  name: string
  relay: SiteEndpoints
  /** The addresses the Site's machines have on the internet, a router's in front of them included: outside every private range, so named here. */
  closed: string[]
}

/** A Computer's namespace: it reaches its relay and the public internet, but no private address and none of ours. */
export function computerManifests({ name, relay, closed }: ComputerBoundary): object[] {
  const ours = closed.filter(address => !NOT_PUBLIC_LIST.check(address))
  return [namespace(name, { 'agenthix.io/kind': 'computer' }), policy(name, [NAME_SERVER, endpoints(relay), everywhereExcept([...NOT_PUBLIC, ...ours])])]
}
