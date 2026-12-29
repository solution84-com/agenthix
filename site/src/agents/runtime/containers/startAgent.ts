/**
 * Starting an agent's container, on whatever runs them. Apart from the rest of the interface because what it needs
 * reaches the container manager, which uses the rest.
 */
import { hereInCluster } from '../../cluster/here'
import { startOnCluster } from '../../cluster/startAgent'
import type { ContainerLimits } from '../containerLimits'
import { docker } from '../containerLifecycle'
import { ensureAgentNetwork, releaseAgentNetwork } from '../containerNetwork'
import { buildContainerRunCommand } from '../containerRunArgs'
import type { AgentMounts, ContainerContext, ContainerKey } from '../containerTypes'

export type AgentAsk = { name: string; key: ContainerKey; ctx: ContainerContext; mounts: AgentMounts; limits: ContainerLimits }

/**
 * Starts it idle, on a network of its own whose only other member is the site. Its folders are there already, and
 * nothing of its name is. Gives the runtime's own id for it, when it has one.
 */
export async function startAgentContainer(ask: AgentAsk): Promise<string | null> {
  const here = hereInCluster()
  if (here) return startOnCluster(here.api, here.site, ask)
  const { name, key, ctx, mounts, limits } = ask
  // ADR-0066: marked `pending` until the container is up, and released in `finally`, so a sweep racing this start
  // never takes a network with nothing attached to it yet.
  const network = await ensureAgentNetwork(name, 'agents', { internal: key.offline === true })
  try {
    const { args, clientEnv } = buildContainerRunCommand(key, ctx, name, mounts, network, limits)
    const id = (await docker(args, clientEnv)).stdout.trim()
    return /^[0-9a-f]{12,64}$/.test(id) ? id : null
  } finally {
    releaseAgentNetwork(name)
  }
}
