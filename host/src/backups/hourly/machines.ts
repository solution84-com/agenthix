/** The Site's machines as the cluster says them now: which answer, and how much room each has. */
import { DISK_ANNOTATION, parseMachineDisk, type MachineDisk } from '@agenthix/core'
import { JOINING_TAINT } from '../../cluster/k3s'
import { Kubectl } from '../../cluster/kubectl'
import type { Context } from '../../service/context'
import { HOURLY } from './repository'

type Node = {
  metadata: { name: string; annotations?: Record<string, string> }
  spec?: { unschedulable?: boolean; taints?: { key: string }[] }
  status?: { conditions?: { type: string; status: string; lastTransitionTime?: string }[] }
}
export type MachineNow = { machine: string; answers: boolean; since: string | null; takesWork: boolean; disk: MachineDisk | null }

/** Without one that is still joining: its files can be reached only once it is in. */
export async function machinesNow(ctx: Context): Promise<MachineNow[]> {
  const joined = (await new Kubectl(ctx.machineItself!).list<Node>(['nodes'])).filter(n => !n.spec?.taints?.some(t => t.key === JOINING_TAINT))
  return joined.map(({ metadata, spec, status }) => {
    const ready = status?.conditions?.find(c => c.type === 'Ready')
    return {
      machine: metadata.name, answers: ready?.status === 'True', since: ready?.lastTransitionTime ?? null,
      takesWork: !spec?.unschedulable, disk: parseMachineDisk(metadata.annotations?.[DISK_ANNOTATION]),
    }
  })
}

export const freePercent = (m: Pick<MachineNow, 'disk'>): number => (m.disk ? (m.disk.freeBytes / m.disk.totalBytes) * 100 : 0)
export const mostFreeFirst = (a: MachineNow, b: MachineNow): number => (b.disk?.freeBytes ?? 0) - (a.disk?.freeBytes ?? 0)

/** Why a machine can't be given a backup now. */
export function cannotKeep(m: MachineNow | undefined): string | null {
  if (!m?.answers) return 'the machine that keeps it is not answering'
  return m.disk && freePercent(m) < HOURLY.diskFreePercent ? `less than ${HOURLY.diskFreePercent}% of the disk that keeps it is free` : null
}
