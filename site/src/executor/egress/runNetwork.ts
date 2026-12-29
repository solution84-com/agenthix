/**
 * A run's network (workflows spec part 2, *The containers* D and *How an executor container is started*): none at
 * all without hosts; with hosts, its own internal network whose only other member is its own egress proxy, which
 * is also the steps' name server. A proxy serves one run, so runs are told apart by network and process, never by
 * a source address, and nothing listens for a step but on the run's own network: no agent's container, nor any other
 * run's step, is on it. A proxy per run rather than one in the site, because the site in development is not a
 * container and can't join a container's network, and because a site that joined each run's network would put its own
 * server in reach of the steps.
 */
import { formatWorkflowHost, type WorkflowHost } from '@agenthix/core'
import { RunNetworkRefused, type RunNetwork } from '../seams'
import { hereInCluster, inCluster } from '../../agents/cluster/here'
import { siteNamespace } from '../../agents/runtime/containerLabels'
import { createRunNetwork, listRunNetworks, proxyAddress, removeRunNetwork } from '../../agents/runtime/containers/runNetworks'
import { listProxyContainers, startClusterProxy, startProxyContainer, type ProxyContainer } from './proxyContainer'
import { removeContainer } from '../stepRunner'

/** DNS's own port, where the proxy answers the steps' lookups: a container's resolver sends them to no other. */
export const DNS_PORT = 53

export type RunNetworkOptions = {
  /** Tests only: a network the proxy goes out by instead of one of its own, which is then never removed. */
  egressNetwork?: string
  /** Tests only: the name servers the proxy resolves approved names with. */
  upstreamDns?: string[]
}

const NO_NETWORK: RunNetwork = { reach: { kind: 'none' }, release: async () => {} }

export function runNetworkNames(runId: string): { internal: string; egress: string; proxy: string } {
  const base = `${siteNamespace()}-workflow-${runId}`
  return { internal: `${base}-net`, egress: `${base}-egress`, proxy: `${base}-proxy` }
}

export function checkRunHosts(hosts: WorkflowHost[]): void {
  const onDns = hosts.filter(h => h.port === DNS_PORT)
  if (onDns.length > 0) {
    throw new RunNetworkRefused(`A workflow step can't reach ${onDns.map(formatWorkflowHost).join(', ')}: port ${DNS_PORT} `
      + 'is where the site answers the steps\' name lookups. Whoever can change the workflow can propose a version '
      + 'without it. Nothing was changed.')
  }
}

export async function startRunNetwork(runId: string, hosts: WorkflowHost[], opts: RunNetworkOptions = {}): Promise<RunNetwork> {
  if (hosts.length === 0) return NO_NETWORK
  checkRunHosts(hosts)
  const names = runNetworkNames(runId)
  const here = hereInCluster()
  if (here) {
    const its = await startClusterProxy(here, { runId, name: names.proxy, internalNetwork: names.internal, config: { dnsPort: DNS_PORT, hosts }, upstreamDns: opts.upstreamDns })
    return { reach: { kind: 'proxied', network: names.internal, proxy: its.address }, release: its.stop }
  }
  const made: string[] = []
  let proxy: ProxyContainer | null = null
  let released = false
  const release = async () => {
    if (released) return
    released = true
    const problems: string[] = []
    await (proxy ? proxy.stop() : removeContainer(names.proxy)).catch(err => problems.push(String(err)))
    for (const n of made) await removeRunNetwork(n).catch(err => problems.push(String(err)))
    if (problems.length) throw new Error(`The run's network was not all removed: ${problems.join('; ')}`)
  }
  try {
    const subnet = await createRunNetwork(names.internal, runId, true)
    made.push(names.internal)
    let egress = opts.egressNetwork
    if (!egress) {
      await createRunNetwork(names.egress, runId, false)
      made.push(names.egress)
      egress = names.egress
    }
    const address = proxyAddress(subnet)
    proxy = await startProxyContainer({
      runId, name: names.proxy, internalNetwork: names.internal, egressNetwork: egress,
      config: { address, dnsPort: DNS_PORT, hosts }, upstreamDns: opts.upstreamDns,
    })
    return { reach: { kind: 'proxied', network: names.internal, proxy: address }, release }
  } catch (err) {
    await release().catch(() => {})
    throw err
  }
}

/** Every proxy container and run network a crash left behind; how many networks it removed. */
export async function sweepEgress(): Promise<number> {
  for (const name of await listProxyContainers()) await removeContainer(name)
  // A cluster's rules go with the containers they were for.
  if (inCluster()) return 0
  let removed = 0
  for (const name of await listRunNetworks()) {
    await removeRunNetwork(name)
    removed++
  }
  return removed
}
