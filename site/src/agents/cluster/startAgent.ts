/**
 * Starts an agent's container on the cluster (ADR-0242): on the home machine of its place, which has the place's files
 * on its own disk, and on another one, which mounts them from there, once home had no room for a while. Gives Kubernetes'
 * own id for it.
 */
import { OVERFLOW } from '@agenthix/core'
import type { AgentAsk } from '../runtime/containers/startAgent'
import { refuseContainerInDemo } from '../../demo/runtime/noContainers'
import { agentManifests } from './agentPod'
import type { ClusterApi } from './api'
import { clusterContainers, podPath, type Pod } from './containers'
import type { ClusterSite } from './place'
import { podSeen } from './lostLines'
import { machinesWithRoom } from './overflow'
import { serveWhatRuns } from './served'
import { awayFromHome, machinesNow, onMachines, withMachines } from './siteMachines'
import { startPod } from './startPod'

const REMOVE_MS = 30_000

export async function startOnCluster(api: ClusterApi, site: ClusterSite, ask: AgentAsk, withinMs?: number, homeFirstMs: number = OVERFLOW.homeFirstMs): Promise<string> {
  refuseContainerInDemo()
  const { around, pod } = agentManifests(ask, await withMachines(api, site))
  const { onlyOn, onWaitForRoom, stillWanted } = ask.ctx
  const away = async () => {
    const machines = await machinesWithRoom(api, site.machine, pod)
    return machines.length ? awayFromHome(onMachines(pod, machines)) : null
  }
  const alone = !!onlyOn || (await machinesNow(api)).size < 2
  try {
    const started = await startPod(api, ask.name, { around, pod: onMachines(pod, [onlyOn ?? site.machine]) }, {
      withinMs, onWaitForRoom, stillWanted,
      ...(alone ? {} : { otherwise: { afterMs: homeFirstMs, everyMs: OVERFLOW.lookAgainMs, pod: away } }),
      // Until its folders are served there, the machine tries again to mount them.
      onPlaced: async machine => { if (machine !== site.machine) await serveWhatRuns(api, site) },
    })
    podSeen(ask.name, started.metadata.uid)
    return started.metadata.uid
  } catch (err) {
    // Left there, one that nobody waits for would start as soon as there is room, and take it.
    await clusterContainers(api, site).remove(ask.name, REMOVE_MS).catch(() => {})
    throw err
  }
}

/** The machine a container of this Site is on. */
export async function machineOf(api: ClusterApi, name: string): Promise<string> {
  const { spec: { nodeName } } = await api.call<Pod>('GET', podPath(name))
  if (!nodeName) throw new Error(`${name} is on no machine`)
  return nodeName
}
