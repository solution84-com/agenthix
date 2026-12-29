/** `runtime/containers/openOnce.ts` on the cluster: an idle pod, the command in it, and both gone when it ends. */
import type { ChildProcess } from 'node:child_process'
import { refuseContainerInDemo } from '../../demo/runtime/noContainers'
import type { OnceAsk, OnceKind, OpenOnce } from '../runtime/containers/openOnce'
import { processLater } from '../runtime/containers/processLater'
import type { ClusterSite } from './place'
import type { ClusterApi } from './api'
import { clusterContainers, CONTAINER, dropNamespace, namespaceFor, POD } from './containers'
import { onceObjects } from './oncePod'
import { openInPod } from './podProcess'
import { startCommand, startInput } from './starting'
import { withMachines } from './siteMachines'
import { startPod } from './startPod'

/** Those a run waits for the removal of, which it asks for itself. */
const REMOVED_BY_CALLER: readonly OnceKind[] = ['executor', 'egress-proxy']
const REMOVE_MS = 30_000

type Place = Pick<ClusterSite, 'machine' | 'root' | 'machines'>

const begin = (api: ClusterApi, ask: OnceAsk) => openInPod(
  api, { namespace: namespaceFor(ask.name), pod: POD, container: CONTAINER },
  startCommand([...ask.command], ask.folder), startInput({ ...ask.env, ...ask.hiddenEnv }),
)

export function clusterOnce(api: ClusterApi, site: Place, problem: (err: unknown) => void = () => {}): OpenOnce {
  return ask => {
    refuseContainerInDemo()
    const objects = onceObjects(ask, site)
    const drop = () => dropNamespace(api, namespaceFor(ask.name), objects.volumes, REMOVE_MS).catch(problem)
    let ended = false
    let started = false
    const child: ChildProcess = processLater(async () => {
      try {
        await startPod(api, ask.name, onceObjects(ask, await withMachines(api, site)), { stillWanted: () => Promise.resolve(!ended) })
        started = true
      } finally {
        // Nobody is told of one that never ran, or that was given up while it started, so it goes here.
        if (!started || ended) void drop()
      }
    }, () => begin(api, ask))
    const over = () => {
      if (ended) return
      ended = true
      if (started && !REMOVED_BY_CALLER.includes(ask.kind)) void clusterContainers(api, site).remove(ask.name, REMOVE_MS).catch(problem)
    }
    child.on('exit', over)
    child.on('error', over)
    if (ask.input === false) child.stdin!.end()
    return child
  }
}

/**
 * A run's egress proxy: its pod first, since its address is the pod's own, then its program, which is told that
 * address. The caller removes it.
 */
export async function clusterProxy(api: ClusterApi, site: Place, ask: OnceAsk): Promise<{ address: string; open(): ChildProcess }> {
  refuseContainerInDemo()
  const objects = onceObjects(ask, site)
  try {
    const address = (await startPod(api, ask.name, onceObjects(ask, await withMachines(api, site)))).status?.podIP
    if (!address) throw new Error(`${ask.name} has no address`)
    return { address, open: () => begin(api, ask) }
  } catch (err) {
    await dropNamespace(api, namespaceFor(ask.name), objects.volumes, REMOVE_MS).catch(() => {})
    throw err
  }
}
