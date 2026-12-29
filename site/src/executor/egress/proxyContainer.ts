/**
 * A run's egress proxy container: the proxy's program (`program/`) in a container of its own, on the run's internal
 * network at a fixed address and on its own way out. It runs in the site's executor image, which has Node, as the
 * same unprivileged user as the steps and hardened as they are, and is handed its program on standard input, so
 * nothing of it is on the machine's disk. The site stays attached to it until the run ends; nothing the proxy
 * writes is logged.
 */
import type { ChildProcess } from 'node:child_process'
import type { Here } from '../../agents/cluster/here'
import { clusterProxy } from '../../agents/cluster/openOnce'
import { executorImageName } from '../../agents/runtime/agentImage'
import { labelKey, siteIdLabel } from '../../agents/runtime/containerLabels'
import { containers } from '../../agents/runtime/containers'
import { imageId } from '../../agents/runtime/containers/images'
import { openOnce, type OnceAsk } from '../../agents/runtime/containers/openOnce'
import { STEP_UID } from '../stepContainer'
import { removeContainer } from '../stepRunner'
import type { EgressProxyConfig } from './program/proxyMain'
import { egressProxyProgram } from './program/source'

const READY_TIMEOUT_MS = 30_000
const INSPECT_TIMEOUT_MS = 30_000

export const proxyLabel = () => labelKey('workflow-proxy')

export type ProxyContainerSpec = {
  runId: string
  name: string
  internalNetwork: string
  egressNetwork: string
  config: EgressProxyConfig
  /** Name servers the proxy itself resolves with; the runtime's own when empty. Tests point it at a logging resolver. */
  upstreamDns?: string[]
}

export type ProxyContainer = { stop(): Promise<void> }

export function proxyAsk(s: ProxyContainerSpec, image: string): OnceAsk {
  return {
    kind: 'egress-proxy',
    name: s.name,
    labels: { [proxyLabel()]: s.runId },
    image,
    command: ['node', '--input-type=module', '-'],
    user: STEP_UID,
    limits: { memoryBytes: 256 * 1024 ** 2, processes: 64, cpus: 1 },
    network: { kind: 'proxy', network: s.internalNetwork, address: s.config.address, wayOut: s.egressNetwork, nameServers: s.upstreamDns },
  }
}

async function proxyImage(): Promise<string> {
  const name = executorImageName()
  return imageId(name, INSPECT_TIMEOUT_MS).catch(() => {
    throw new Error(`The egress proxy runs in the executor image ${name}, which this machine does not have.`)
  })
}

/** Starts the proxy, and returns once it listens; on any failure it is removed again and this throws. */
export async function startProxyContainer(s: ProxyContainerSpec): Promise<ProxyContainer> {
  const child = openOnce(proxyAsk(s, await proxyImage()))
  const stop = async () => {
    child.kill()
    await removeContainer(s.name)
  }
  try {
    await ready(child, egressProxyProgram(s.config))
    return { stop }
  } catch (err) {
    await stop().catch(() => {})
    throw err
  }
}

/** On a cluster: its address is its pod's own, so the pod comes first and the program is told it. */
export async function startClusterProxy(
  { api, site }: Here, s: Omit<ProxyContainerSpec, 'config' | 'egressNetwork'> & { config: Omit<EgressProxyConfig, 'address'> },
): Promise<ProxyContainer & { address: string }> {
  const spec = { ...s, egressNetwork: '' }
  const { address, open } = await clusterProxy(api, site, proxyAsk({ ...spec, config: { ...s.config, address: '' } }, executorImageName()))
  const child = open()
  const stop = async () => {
    child.kill()
    await removeContainer(s.name)
  }
  try {
    await ready(child, egressProxyProgram({ ...s.config, address }))
    return { address, stop }
  } catch (err) {
    await stop().catch(() => {})
    throw err
  }
}

function ready(child: ChildProcess, program: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let out = ''
    let err = ''
    let settled = false
    const settle = (e?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (e) reject(e)
      else resolve()
    }
    // From when it starts: making its container is not its time.
    let timer: NodeJS.Timeout | undefined
    child.once('spawn', () => {
      if (!settled) timer = setTimeout(() => settle(new Error(`The egress proxy was not ready within ${READY_TIMEOUT_MS / 1000} s.`)), READY_TIMEOUT_MS)
    })
    child.stdout!.on('data', d => {
      if (settled) return
      out += d
      for (const line of out.split('\n').slice(0, -1)) {
        const said = parse(line)
        if (said?.ready === true) settle()
        else if (typeof said?.failed === 'string') settle(new Error(`The egress proxy could not start: ${said.failed}.`))
      }
    })
    child.stderr!.on('data', d => { if (!settled) err = (err + d).slice(-2000) })
    child.on('error', e => settle(e))
    child.on('exit', code => settle(new Error(`The egress proxy stopped as it started (${code}): ${err.trim()}`)))
    child.stdin!.on('error', () => {})
    child.stdin!.end(program)
  })
}

function parse(line: string): { ready?: unknown; failed?: unknown } | null {
  try {
    return JSON.parse(line) as { ready?: unknown; failed?: unknown }
  } catch {
    return null
  }
}

/** The proxy containers on this machine of this site's namespace, of every run. */
export async function listProxyContainers(): Promise<string[]> {
  const found = await containers().list({ labels: { [proxyLabel()]: null, ...siteIdLabel() }, stopped: true, timeoutMs: INSPECT_TIMEOUT_MS })
  return found.map(c => c.name)
}
