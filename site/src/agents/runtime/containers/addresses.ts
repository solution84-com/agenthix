/** Where an agent's container's requests to the site come from. */
import { podPath, type Pod } from '../../cluster/containers'
import { hereInCluster } from '../../cluster/here'
import { dockerWithin } from '../containerLifecycle'
import { agentNetworkName } from '../containerNetwork'

/** The container's address on its own agent network, or null when it has none. */
export async function containerAddress(name: string, timeoutMs: number): Promise<string | null> {
  try {
    const here = hereInCluster()
    if (here) return (await here.api.call<Pod>('GET', podPath(name), { timeoutMs })).status?.podIP ?? null
    const { stdout } = await dockerWithin(['container', 'inspect', '--format', '{{json .NetworkSettings.Networks}}', name], timeoutMs)
    const networks = JSON.parse(stdout.trim() || '{}') as Record<string, { IPAddress?: string }>
    return networks[agentNetworkName(name)]?.IPAddress || null
  } catch {
    return null
  }
}

/** Whether containers' requests reach this site through a virtual machine's port forwarder. */
export async function forwardedByVm(timeoutMs: number): Promise<boolean> {
  if (process.env.SITE_CONTAINER_NAME) return false
  if (process.platform !== 'linux') return true
  try {
    const { stdout } = await dockerWithin(['info', '--format', '{{.OperatingSystem}}'], timeoutMs)
    return /docker desktop/i.test(stdout)
  } catch {
    return false
  }
}
