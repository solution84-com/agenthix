/** Which of the Site's other machines a run may go to now, when its home has no room (the rules: core's cluster/overflow.ts). */
import { DISK_ANNOTATION, OVERFLOW, parseMachineDisk } from '@agenthix/core'
import type { ClusterApi } from './api'

export type Amounts = { cpu?: string; memory?: string }
export type Machine = {
  metadata: { name: string; annotations?: Record<string, string> }
  spec?: { unschedulable?: boolean; taints?: { effect: string }[] }
  status?: { allocatable?: Amounts; conditions?: { type: string; status: string }[] }
}
type Container = { resources?: { requests?: Amounts } }
export type Asking = { spec?: { nodeName?: string; overhead?: Amounts; containers?: Container[]; initContainers?: Container[] } }

const UNITS: Record<string, number> = { '': 1, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12, Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40 }

/** An amount as Kubernetes writes one: `512Mi`, `50m`, `2`. */
export function amount(text = '0'): number {
  const [, number, unit] = /^(\d+(?:\.\d+)?)([a-zA-Z]*)$/.exec(text) ?? []
  const by = UNITS[unit ?? '-']
  if (by === undefined) throw new Error(`Not an amount: ${text}`)
  return Number(number) * by
}

/** What the scheduler counts for it: its containers together, or its largest first step when that is more. */
export function asks({ spec }: Asking, what: keyof Amounts): number {
  const of = (c: Container) => amount(c.resources?.requests?.[what])
  return Math.max((spec?.containers ?? []).reduce((sum, c) => sum + of(c), 0), ...(spec?.initContainers ?? []).map(of)) + amount(spec?.overhead?.[what])
}

const is = (m: Machine, condition: string) => m.status?.conditions?.some(c => c.type === condition && c.status === 'True') ?? false
export const takesWork = (m: Machine) => is(m, 'Ready') && !is(m, 'DiskPressure') && !m.spec?.unschedulable && !m.spec?.taints?.some(t => t.effect !== 'PreferNoSchedule')

/** Those that are up and open to new work. */
export const machinesTakingWork = async (api: ClusterApi): Promise<Machine[]> => (await api.call<{ items: Machine[] }>('GET', '/api/v1/nodes')).items.filter(takesWork)

/** Every pod that has not ended, placed or waiting. */
export const podsNow = async (api: ClusterApi): Promise<Asking[]> => (await api.call<{ items: Asking[] }>('GET', '/api/v1/pods?fieldSelector=status.phase!%3DSucceeded,status.phase!%3DFailed')).items

export async function machinesWithRoom(api: ClusterApi, home: string, pod: object): Promise<string[]> {
  const { items: machines } = await api.call<{ items: Machine[] }>('GET', '/api/v1/nodes')
  // What a run writes goes to its home's disk, wherever it runs, and a home that doesn't answer has its files.
  if (!machines.some(m => m.metadata.name === home && is(m, 'Ready') && !is(m, 'DiskPressure'))) return []
  const others = machines.filter(m => m.metadata.name !== home && takesWork(m))
  if (!others.length) return []
  const pods = await podsNow(api)
  const memory = asks(pod, 'memory')
  return others.filter(m => {
    const disk = parseMachineDisk(m.metadata.annotations?.[DISK_ANNOTATION])
    // One that has not said is not known to have any.
    if (!disk || disk.freeBytes / disk.totalBytes < OVERFLOW.diskFreePercent / 100) return false
    const there = pods.filter(p => p.spec?.nodeName === m.metadata.name)
    const left = (what: keyof Amounts) => amount(m.status?.allocatable?.[what]) - there.reduce((sum, p) => sum + asks(p, what), 0) - asks(pod, what)
    return left('cpu') >= 0 && left('memory') >= Math.max(memory, OVERFLOW.memoryKeptFree * amount(m.status?.allocatable?.memory))
  }).map(m => m.metadata.name)
}
