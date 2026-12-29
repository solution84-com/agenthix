/**
 * What a site that stopped, or a place that is gone, left on the cluster: whole namespaces, with the volumes kept for
 * them. A volume's folder is never touched. Run at the site's start, before anything of its own is running.
 */
import { HOME_LABEL } from '@agenthix/core'
import { labelKey } from '../runtime/containerLabels'
import type { ClusterApi } from './api'
import { ONCE_LABEL } from './boundary'
import { dropNamespace, dropPod, LABELS_ANNOTATION, labelsIn } from './containers'

type Namespace = { metadata: { name: string; labels?: Record<string, string>; annotations?: Record<string, string>; deletionTimestamp?: string } }
type Volume = { metadata: { name: string }; spec: { claimRef?: { namespace?: string } } }

/**
 * `places`: those that are still there, as `<ownerType>:<ownerId>`, of the ones `machine` is home to; what another
 * process of the Site started for its own is left alone. How many namespaces it removed.
 */
export async function sweepCluster(api: ClusterApi, places: Set<string>, machine: string): Promise<number> {
  const { items } = await api.call<{ items: Namespace[] }>('GET', `/api/v1/namespaces?labelSelector=agenthix.io/kind%3Druns,${HOME_LABEL}%3D${machine}`)
  const leftOver = items.filter(({ metadata: { labels = {}, annotations, deletionTimestamp } }) => {
    if (deletionTimestamp) return false
    if (ONCE_LABEL in labels) return true
    const its = labelsIn(annotations?.[LABELS_ANNOTATION])
    const owner = its[labelKey('owner')]
    return !owner || !places.has(owner)
  })
  const volumes = leftOver.length ? (await api.call<{ items: Volume[] }>('GET', '/api/v1/persistentvolumes')).items : []
  for (const { metadata: { name } } of leftOver) {
    await dropNamespace(api, name, volumes.filter(v => v.spec.claimRef?.namespace === name).map(v => v.metadata.name))
  }
  return leftOver.length
}

const GONE_MS = 60_000

/**
 * Removes the namespaces `machine` had for a place whose files leave it, and waits until they are gone: a volume keeps
 * the folder it was made for, and a container of the same name has the same namespace wherever its place is kept.
 * `lost`: the machine doesn't answer, so nobody will say that its containers have ended, and none is waited for.
 */
export async function dropPlace(api: ClusterApi, place: string, machine: string, { lost = false, withinMs = GONE_MS } = {}): Promise<void> {
  const its = async () => (await api.call<{ items: Namespace[] }>('GET', `/api/v1/namespaces?labelSelector=agenthix.io/kind%3Druns,${HOME_LABEL}%3D${machine}`))
    .items.filter(n => labelsIn(n.metadata.annotations?.[LABELS_ANNOTATION])[labelKey('owner')] === place)
  const found = await its()
  if (!found.length) return
  const volumes = (await api.call<{ items: Volume[] }>('GET', '/api/v1/persistentvolumes')).items
  for (const { metadata: { name } } of found) {
    if (lost) await dropPod(api, name)
    await dropNamespace(api, name, volumes.filter(v => v.spec.claimRef?.namespace === name).map(v => v.metadata.name))
  }
  const until = Date.now() + withinMs
  const removed = new Set(found.map(n => n.metadata.name))
  const volumesLeft = async () => (await api.call<{ items: Volume[] }>('GET', '/api/v1/persistentvolumes')).items.some(v => removed.has(v.spec.claimRef?.namespace ?? ''))
  while ((await its()).length || await volumesLeft()) {
    if (Date.now() > until) throw new Error('What ran for a place was not removed in time')
    await new Promise(resolve => setTimeout(resolve, 250))
  }
}
