import { clusterContainers } from '../../cluster/containers'
import { hereInCluster } from '../../cluster/here'
import type { ClusterApi } from '../../cluster/api'
import { LostMachines } from '../../cluster/lostMachines'
import { notifyContainerDestroyed } from '../containerDestroyed'
import { dockerContainers } from './docker'
import type { Containers } from './types'

export type { ContainerFacts, Containers, Found, ListAsk, OpenAsk, Output, RunAsk } from './types'

// Made at the first call: the Docker one uses containerLifecycle.ts, which uses this.
let made: Containers | undefined

/** What runs this site's containers. */
export function containers(): Containers {
  if (made) return made
  const here = hereInCluster()
  return made = here ? clusterContainers(here.api, here.site) : dockerContainers()
}

let watching: LostMachines | undefined

/** The one watch on the machines this process's runs are away on. */
export const lostMachines = (api: ClusterApi): LostMachines => (watching ??= new LostMachines(api, containers(), notifyContainerDestroyed))
