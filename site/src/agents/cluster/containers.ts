/**
 * The site's containers on its cluster (ADR-0241). Each is one pod in a namespace of its own, named for it, so its
 * network rules and its folders' claims are its own. The namespace outlives the pod: a container of the same name
 * started again finds its folders there. Each process of the Site finds those of its own machine's projects alone.
 */
import { createHash } from 'node:crypto'
import { HOME_LABEL } from '@agenthix/core'
import { refuseContainerInDemo } from '../../demo/runtime/noContainers'
import type { Containers, Found, Output } from '../runtime/containers/types'
import { ClusterError, type ClusterApi } from './api'
import { lineLost, lineOpened, podNow, podSeen } from './lostLines'
import { LineLost, openInPod } from './podProcess'
import type { ClusterSite } from './place'
import { serveWhatRuns } from './served'
import { machineLost } from './siteMachines'
import { startCommand, startInput } from './starting'
import { volumeOf } from './volumes'

/** The one pod of a container's namespace, and the one container in it. */
export const POD = 'run'
export const CONTAINER = 'run'
/** Our labels, as JSON: Kubernetes' own can't hold every value of ours (`user:<id>`). */
export const LABELS_ANNOTATION = 'agenthix.io/labels'
export const POD_LABEL = 'agenthix.io/container'
/** `POD_LABEL`'s values. One that runs one command takes its namespace and volumes with it. */
export const ONCE = 'once'
export const AGENT = 'agent'
export const NAME_ANNOTATION = 'agenthix.io/name'

const MOST_OUTPUT = 10 * 1024 * 1024
const REMOVED_POLL_MS = 200
/** For a pod to end, which it is then killed for. Given none, Kubernetes forgets it at once, whether or not it still runs. */
export const END_SECONDS = 1
/** Removed from a lost machine, which may still reach their folders. */
const unserved = new Set<string>()

/** A container's namespace: readable, within Kubernetes' 63 characters, and never two containers' the same. */
export function namespaceFor(name: string): string {
  const readable = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 32)
  return `agenthix-runs-${readable}-${createHash('sha256').update(name).digest('hex').slice(0, 12)}`.replace(/--+/g, '-')
}

type ContainerState = { terminated?: { reason?: string; message?: string }; waiting?: { reason?: string; message?: string } }
type PodStatus = {
  phase?: string
  reason?: string
  message?: string
  podIP?: string
  conditions?: { type: string; status: string; reason?: string; message?: string }[]
  containerStatuses?: { state?: ContainerState; lastState?: ContainerState }[]
}
type Affinity = { nodeAffinity?: { requiredDuringSchedulingIgnoredDuringExecution?: { nodeSelectorTerms: { matchExpressions?: { key: string; values?: readonly string[] }[] }[] } } }
export type Pod = {
  metadata: { name: string; namespace: string; uid: string; resourceVersion?: string; labels?: Record<string, string>; annotations?: Record<string, string>; deletionTimestamp?: string }
  spec: { nodeName?: string; affinity?: Affinity; containers: { resources?: { limits?: { memory?: string } } }[]; volumes?: { persistentVolumeClaim?: { claimName: string } }[] }
  status?: PodStatus
}

export const podPath = (name: string) => `/api/v1/namespaces/${namespaceFor(name)}/pods/${POD}`
/** One on a machine that stopped answering still counts as running to Kubernetes, but no longer as ready. */
const running = (pod: Pod) => pod.status?.phase === 'Running' && !pod.metadata.deletionTimestamp && !pod.status.conditions?.some(c => c.type === 'Ready' && c.status === 'False')
const notThere = (err: unknown) => err instanceof ClusterError && err.status === 404

/** Removes a namespace, all in it, and the volumes it had. Kubernetes goes on with it after this returns. */
export async function dropNamespace(api: ClusterApi, namespace: string, volumes: string[], timeoutMs?: number): Promise<void> {
  for (const path of [`/api/v1/namespaces/${namespace}`, ...volumes.map(v => `/api/v1/persistentvolumes/${v}`)]) {
    await api.call('DELETE', path, { timeoutMs }).catch((err: unknown) => { if (!notThere(err)) throw err })
  }
}

/** Asks for a container's pod to end: that one alone, when its `uid` is given. `force`: forgets it at once. */
export const endPod = (api: ClusterApi, name: string, { uid, force, timeoutMs }: { uid?: string; force?: boolean; timeoutMs?: number }): Promise<Pod> =>
  api.call<Pod>('DELETE', podPath(name), {
    body: { apiVersion: 'v1', kind: 'DeleteOptions', gracePeriodSeconds: force ? 0 : END_SECONDS, ...(uid ? { preconditions: { uid } } : {}) }, timeoutMs,
  })

/** Forgets a namespace's pod at once, whether or not its machine says that it has ended. */
export async function dropPod(api: ClusterApi, namespace: string): Promise<void> {
  await api.call('DELETE', `/api/v1/namespaces/${namespace}/pods/${POD}`, { body: { apiVersion: 'v1', kind: 'DeleteOptions', gracePeriodSeconds: 0 } })
    .catch((err: unknown) => { if (!notThere(err)) throw err })
}

/** The volumes a pod's description names. */
const volumesOf = (pod: Pod) =>
  (pod.spec.volumes ?? []).flatMap(v => (v.persistentVolumeClaim ? [volumeOf(pod.metadata.namespace, v.persistentVolumeClaim.claimName)] : []))

/** Our labels, from the annotation that holds them. */
export function labelsIn(annotation: string | undefined): Record<string, string> {
  try {
    const labels = JSON.parse(annotation ?? '{}') as unknown
    return labels && typeof labels === 'object' ? labels as Record<string, string> : {}
  } catch {
    return {}
  }
}

export function clusterContainers(api: ClusterApi, site: Pick<ClusterSite, 'machine' | 'root'>): Containers {
  const going = new Map<string, Set<{ cut(): void }>>()
  const begin = (...[name, command, { folder, env = {}, signal } = {}]: Parameters<Containers['open']>): ReturnType<typeof openInPod> => {
    refuseContainerInDemo()
    const child = openInPod(api, { namespace: namespaceFor(name), pod: POD, container: CONTAINER }, startCommand([...command], folder), startInput(env), signal)
    const its = going.get(name) ?? new Set()
    going.set(name, its.add(child))
    child.once('exit', () => { if (its.delete(child) && !its.size && going.get(name) === its) going.delete(name) })
    return child
  }

  /** For what waits on its command for as long as that runs, a harness: what is asked with `run` is asked again. */
  const open: Containers['open'] = (name, command, ask) => {
    const child = begin(name, command, ask)
    const pod = podNow(name)
    if (pod) {
      child.once('exit', lineOpened(pod, child))
      child.on('error', (err) => { if (err instanceof LineLost) lineLost(name, pod, err.message) })
    }
    return child
  }

  const run: Containers['run'] = (name, command, { timeoutMs } = {}) => new Promise<Output>((resolve, reject) => {
    const child = begin(name, command)
    const parts = { stdout: [] as Buffer[], stderr: [] as Buffer[] }
    let size = 0
    let settled = false
    const settle = (act: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      act()
      child.kill()
    }
    const output = (): Output => ({ stdout: Buffer.concat(parts.stdout).toString('utf8'), stderr: Buffer.concat(parts.stderr).toString('utf8') })
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => settle(() => reject(new Error(`No answer from ${name} within ${timeoutMs / 1000} seconds`))), timeoutMs)
    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream]!.on('data', (part: Buffer) => {
        size += part.length
        if (size > MOST_OUTPUT) return settle(() => reject(new Error(`A command in ${name} wrote more than can be read`)))
        parts[stream].push(part)
      })
    }
    child.on('error', err => settle(() => reject(err)))
    child.stdin!.on('error', () => {})
    child.stdin!.end()
    child.on('close', code => settle(() => {
      if (code === 0) return resolve(output())
      const { stdout, stderr } = output()
      // As a failed program is told of by Node: its exit code and what it wrote.
      reject(Object.assign(new Error(`A command in ${name} failed with ${code}: ${stderr.trim()}`), { code, stdout, stderr }))
    }))
  })

  return {
    async list({ labels, show = [], stopped, timeoutMs }) {
      const { items } = await api.call<{ items: Pod[] }>('GET', `/api/v1/pods?labelSelector=${POD_LABEL},${HOME_LABEL}%3D${site.machine}`, { timeoutMs })
      return items.flatMap((pod): Found[] => {
        const name = pod.metadata.annotations?.[NAME_ANNOTATION]
        const its = labelsIn(pod.metadata.annotations?.[LABELS_ANNOTATION])
        if (!name || !(stopped || running(pod))) return []
        if (!Object.entries(labels).every(([label, value]) => (value === null ? label in its : its[label] === value))) return []
        return [{ name, labels: Object.fromEntries(show.map(label => [label, its[label] ?? ''])) }]
      })
    },
    async isRunning(name, timeoutMs) {
      const pod = await api.call<Pod>('GET', podPath(name), { timeoutMs })
      if (!running(pod)) return false
      podSeen(name, pod.metadata.uid)
      return true
    },
    async facts(name, timeoutMs) {
      const pod = await api.call<Pod>('GET', podPath(name), { timeoutMs })
      const ended = pod.status?.containerStatuses?.flatMap(c => [c.state?.terminated?.reason, c.lastState?.terminated?.reason]) ?? []
      // The most processes is one number for every pod of a machine, which a pod's description doesn't hold.
      return { oomKilled: ended.includes('OOMKilled'), memory: Number(pod.spec.containers[0]?.resources?.limits?.memory) || 0, pids: 0 }
    },
    async remove(name, timeoutMs, uid) {
      const until = Date.now() + timeoutMs
      let pod: Pod
      try {
        pod = await endPod(api, name, { uid, timeoutMs })
      } catch (err) {
        // Another has its name.
        if (uid && err instanceof ClusterError && err.status === 409) return 'absent'
        if (!notThere(err)) throw err
        if (unserved.has(name)) await serveWhatRuns(api, site)
        unserved.delete(name)
        return 'absent'
      }
      // Nobody will say that one on a lost machine has ended, so it is cut off from its folders instead, below.
      if (pod.spec.nodeName && pod.spec.nodeName !== site.machine && await machineLost(api, pod.spec.nodeName)) {
        unserved.add(name)
        await endPod(api, name, { uid: pod.metadata.uid, force: true, timeoutMs }).catch((err: unknown) => { if (!notThere(err)) throw err })
      }
      const once = pod.metadata.labels?.[POD_LABEL] === ONCE
      // Its name can be used again only once it is gone.
      for (;;) {
        const there = await api.call<Pod>('GET', podPath(name), { timeoutMs }).catch((err: unknown) => {
          if (notThere(err)) return null
          throw err
        })
        if (!there || there.metadata.uid !== pod.metadata.uid) break
        if (Date.now() > until) {
          // Nobody asks for this one again.
          if (once) await dropNamespace(api, pod.metadata.namespace, volumesOf(pod), timeoutMs)
          throw new Error(`${name} was not removed within ${timeoutMs / 1000} seconds`)
        }
        await new Promise(r => setTimeout(r, REMOVED_POLL_MS))
      }
      const commands = going.get(name)
      going.delete(name)
      try {
        if (once) await dropNamespace(api, pod.metadata.namespace, volumesOf(pod), timeoutMs)
        // Before anyone hears that it is gone: its machine, should it be cut off and still run it, reaches its folders no more.
        else if (pod.spec.nodeName && pod.spec.nodeName !== site.machine) await serveWhatRuns(api, site)
        unserved.delete(name)
      } finally {
        commands?.forEach(c => c.cut())
      }
      return 'removed'
    },
    run,
    open,
  }
}
