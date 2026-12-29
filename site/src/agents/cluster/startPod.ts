/** Starts a pod on the cluster: what is around it first, then the pod itself, and waits until it runs. */
import { ClusterError, type ClusterApi } from './api'
import { namespaceFor, podPath, type Pod } from './containers'
import { shortOn } from './siteMachines'

const PLURAL: Record<string, string> = {
  Namespace: '/api/v1/namespaces', PersistentVolume: '/api/v1/persistentvolumes',
  PersistentVolumeClaim: 'persistentvolumeclaims', ConfigMap: 'configmaps', NetworkPolicy: 'networkpolicies',
}
/** A first start fetches the image. */
const START_MS = 5 * 60_000
const POLL_MS = 100
const ROOM_POLL_MS = 1_000
/** What Kubernetes would go on retrying, and a person must hear of instead. */
const WILL_NOT_START = new Set(['ErrImagePull', 'ImagePullBackOff', 'InvalidImageName', 'CreateContainerConfigError', 'CreateContainerError'])

type Manifest = { apiVersion: string; kind: string; metadata: { name: string; namespace?: string } }

function pathOf({ apiVersion, kind, metadata: { name, namespace } }: Manifest): string {
  const plural = PLURAL[kind]
  if (!plural) throw new Error(`No path for a ${kind}`)
  if (!namespace) return `${plural}/${name}`
  return `${apiVersion === 'v1' ? '/api/v1' : `/apis/${apiVersion}`}/namespaces/${namespace}/${plural}/${name}`
}

/** Why it can't start, when Kubernetes already knows. */
function problemOf(pod: Pod): string | null {
  const { phase, reason, message, containerStatuses } = pod.status ?? {}
  if (phase === 'Failed' || phase === 'Succeeded') return message ?? containerStatuses?.[0]?.state?.terminated?.message ?? reason ?? 'it ended as it started'
  const waiting = containerStatuses?.[0]?.state?.waiting
  return waiting?.reason && WILL_NOT_START.has(waiting.reason) ? waiting.message ?? waiting.reason : null
}

/**
 * What it waits for where it may run: a place, which another's end gives back, or space on a disk that is full. Null
 * when it is held for neither.
 */
export async function waitsFor(api: ClusterApi, pod: Pod): Promise<'slot' | 'disk' | null> {
  const placed = pod.status?.conditions?.find(c => c.type === 'PodScheduled')
  if (placed?.status !== 'False' || placed.reason !== 'Unschedulable') return null
  if (/Insufficient|Too many pods/.test(placed.message ?? '')) return 'slot'
  // Kubernetes says here only that the machine takes no pod now, and on the machine why.
  const short = /taint/.test(placed.message ?? '') ? await shortOn(api, pod) : null
  return short === 'memory' ? 'slot' : short
}

export type StartOptions = {
  /** How long it may take to start, once there is room for it. */
  withinMs?: number
  /** Told when it starts and stops waiting for room, and for which. */
  onWaitForRoom?: (waiting: boolean, what?: 'slot' | 'disk') => void
  /** Asked while it waits for room: false once nobody needs it, and it waits no more. Without it, it waits `withinMs`. */
  stillWanted?: () => Promise<boolean>
  /**
   * Once it has waited `afterMs`, and every `everyMs` after: what to ask for in its place, or null for nothing. One that
   * has to wait as well by the next time is given up for the first again.
   */
  otherwise?: { afterMs: number; everyMs: number; pod: () => Promise<object | null> }
  /** Told the machine it is to run on, before it runs there. */
  onPlaced?: (machine: string) => Promise<void>
}

const ask = async (api: ClusterApi, name: string, pod: object): Promise<string> =>
  (await api.call<Pod>('POST', `/api/v1/namespaces/${namespaceFor(name)}/pods`, { body: pod })).metadata.uid

/** Asks for `other` in the place of a pod that waits for room. Null when that one has changed since, or been placed. */
async function askInstead(api: ClusterApi, name: string, waits: Pod, other: object): Promise<string | null> {
  try {
    const { uid, resourceVersion } = waits.metadata
    await api.call('DELETE', podPath(name), { body: { apiVersion: 'v1', kind: 'DeleteOptions', gracePeriodSeconds: 0, preconditions: { uid, resourceVersion } } })
  } catch (err) {
    if (err instanceof ClusterError && err.status === 409) return null
    throw err
  }
  return ask(api, name, other)
}

/** `name`: the container's, as the rest of the site knows it. `around` is in the order it is to be made. */
export async function startPod(
  api: ClusterApi, name: string, { around, pod }: { around: object[]; pod: object },
  { withinMs = START_MS, onWaitForRoom, stillWanted, otherwise, onPlaced }: StartOptions = {},
): Promise<Pod> {
  // In order: a claim needs its namespace, and the rules on the network are there before anything they hold back.
  for (const object of around) await api.apply(pathOf(object as Manifest), object)
  let uid = await ask(api, name, pod)
  let look = otherwise ? Date.now() + otherwise.afterMs : Infinity
  let instead = false
  let until = Date.now() + withinMs
  let waiting: 'slot' | 'disk' | null = null
  let placed = false
  const waits = (now: typeof waiting) => {
    if (now === waiting) return
    waiting = now
    until = Date.now() + withinMs
    if (now) onWaitForRoom?.(true, now)
    else onWaitForRoom?.(false)
  }
  try {
    for (;;) {
      const now = await api.call<Pod>('GET', podPath(name))
      const what = now.metadata.uid === uid && !now.metadata.deletionTimestamp ? await waitsFor(api, now) : null
      if (what) {
        waits(what)
        if (stillWanted ? !(await stillWanted()) : Date.now() > until) throw new Error(`${name} was not started: ${stillWanted ? 'it was stopped while it waited for room' : 'no machine had room for it'}`)
        if (otherwise && Date.now() >= look) {
          look = Date.now() + otherwise.everyMs
          const next = instead ? pod : await otherwise.pod()
          const other = next && await askInstead(api, name, now, next)
          if (other) {
            uid = other
            instead = !instead
            continue
          }
        }
        await new Promise(r => setTimeout(r, ROOM_POLL_MS))
        continue
      }
      waits(null)
      if (now.metadata.uid !== uid) throw new Error(`${name} was replaced while it started`)
      if (now.metadata.deletionTimestamp) throw new Error(`${name} was removed while it started`)
      if (now.spec?.nodeName && !placed) {
        placed = true
        await onPlaced?.(now.spec.nodeName)
      }
      if (now.status?.phase === 'Running') return now
      const problem = problemOf(now) ?? (Date.now() > until ? `it did not start within ${withinMs / 1000} seconds` : null)
      if (problem) throw new Error(`${name} could not start: ${problem}`)
      await new Promise(r => setTimeout(r, POLL_MS))
    }
  } finally {
    waits(null)
  }
}
