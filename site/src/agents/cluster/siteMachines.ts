/**
 * The addresses of the Site's machines, which no run may reach. Asked of the cluster as each container's rules are
 * made: a machine joins or leaves while the Site runs. Containers that already run keep the rules they have, and each
 * machine's own firewall closes it to them (host/src/cluster/firewall.ts).
 */
import { podAddressOf, PRIORITIES } from '@agenthix/core'
import type { ClusterApi } from './api'
import type { Pod } from './containers'

type Node = { metadata: { name: string }; spec?: { podCIDR?: string }; status?: { addresses?: { type: string; address: string }[]; conditions?: { type: string; status: string }[] } }

export async function withMachines<S extends { machines: string[] }>(api: ClusterApi, site: S): Promise<S> {
  const { items } = await api.call<{ items: Node[] }>('GET', '/api/v1/nodes')
  const now = items.flatMap(n => n.status?.addresses ?? []).filter(a => a.type === 'InternalIP' || a.type === 'ExternalIP').map(a => a.address)
  // A network rule's ranges are of one kind, and a pod has no way out over IPv6.
  return { ...site, machines: [...new Set([...site.machines, ...now.filter(a => !a.includes(':'))])] }
}

/** Whether Kubernetes has not heard from the machine for its own time (about 50 seconds), or no longer has it. */
export async function machineLost(api: ClusterApi, machine: string): Promise<boolean> {
  const { items } = await api.call<{ items: Node[] }>('GET', '/api/v1/nodes')
  return !items.find(n => n.metadata.name === machine)?.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True')
}

/** The Site's machines now, by their names in the cluster, each with the address it calls the cluster's pods from. */
export async function machinesNow(api: ClusterApi): Promise<Map<string, string | null>> {
  const { items } = await api.call<{ items: Node[] }>('GET', '/api/v1/nodes')
  return new Map(items.map(n => [n.metadata.name, podAddressOf(n.spec?.podCIDR ?? '')]))
}

const HOSTNAME = 'kubernetes.io/hostname'

/** What the machines a pod is for have too little of, when that is why nothing is placed on them. */
export async function shortOn(api: ClusterApi, pod: Pod): Promise<'disk' | 'memory' | null> {
  const its = pod.spec.affinity?.nodeAffinity?.requiredDuringSchedulingIgnoredDuringExecution?.nodeSelectorTerms.flatMap(t => t.matchExpressions ?? [])
    .filter(e => e.key === HOSTNAME).flatMap(e => e.values ?? [])
  const { items } = await api.call<{ items: Node[] }>('GET', '/api/v1/nodes')
  const is = (condition: string) => items.some(n => (its ?? []).includes(n.metadata.name) && n.status?.conditions?.some(c => c.type === condition && c.status === 'True'))
  return is('DiskPressure') ? 'disk' : is('MemoryPressure') ? 'memory' : null
}

/** The pod, for those machines alone. */
export const onMachines = <P extends object>(pod: P, machines: readonly string[]): P =>
  withSpec(pod, { affinity: { nodeAffinity: { requiredDuringSchedulingIgnoredDuringExecution: { nodeSelectorTerms: [{ matchExpressions: [{ key: HOSTNAME, operator: 'In', values: machines }] }] } } } })

/** The pod, as a run away from its home machine is: after those at home when both wait. */
export const awayFromHome = <P extends object>(pod: P): P => withSpec(pod, { priorityClassName: PRIORITIES.away })

const withSpec = <P extends object>(pod: P, more: object): P => ({ ...pod, spec: { ...(pod as P & { spec: object }).spec, ...more } })
