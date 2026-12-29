/**
 * How full a machine's disk is, and whether it can run virtual machines, said on it in the cluster by its own host
 * service. The cluster itself only knows whether its disk is full. The Site sends no run away from home to a machine that has little left (core's overflow.ts).
 */
import { DISK_ANNOTATION, homeFolder, VIRTUALISATION_ANNOTATION } from '@agenthix/core'
import type { Context } from '../service/context'
import { installationOf } from '../state/installation'
import type { Machine } from './machine'

/** What a further machine's Kubernetes gave it: it may change its own machine there, and no other. */
export const OWN_CREDENTIAL = '/var/lib/rancher/k3s/agent/kubelet.kubeconfig'

/** Of the disks its containers and its projects' folders are on, the one with the smaller part free. */
const MARK = `
node=$1 key=$2 credential=$3 folder=$4 virtual=$5
if [ ! -c /dev/kvm ]; then can=no; elif systemd-detect-virt --quiet --vm; then can=nested; else can=yes; fi
while [ ! -e "$folder" ]; do folder=$(dirname "$folder"); done
said=$(df -Pk /var/lib/rancher "$folder" | awk 'NR > 1 { part = $4 / ($3 + $4); if (NR == 2 || part < least) { least = part; free = $4; total = $3 + $4 } } END { printf "{\\"freeBytes\\":%.0f,\\"totalBytes\\":%.0f}", free * 1024, total * 1024 }')
k3s kubectl \${credential:+--kubeconfig "$credential"} annotate node "$node" --overwrite "$key=$said" "$virtual=$can" >/dev/null`

export const markDisk = (machine: Machine, node: string, folder: string, further: boolean): Promise<string> =>
  machine.script(MARK, [node, DISK_ANNOTATION, further ? OWN_CREDENTIAL : '', folder, VIRTUALISATION_ANNOTATION])

/** Kept from the host service's start, on every machine of a Site in a cluster. */
export function watchDisk(ctx: Context, everyMs: number, log: (line: string) => void): () => void {
  let looking = false
  let said = ''
  const look = async () => {
    const here = installationOf(ctx.state).cluster
    const paths = here && ctx.machineItself ? await ctx.machinePaths() : null
    if (here && paths) await markDisk(ctx.machineItself!, here.machine, here.joined ? homeFolder(here.joined.root, '', here.machine) : paths.state, !!here.joined)
    said = ''
  }
  const next = () => {
    if (looking) return
    looking = true
    look().catch((err: unknown) => {
      const why = `The Site could not be told how full this machine's disk is, so it may send no run here from elsewhere: ${err instanceof Error ? err.message : String(err)}`
      if (why !== said) log(why)
      said = why
    }).finally(() => { looking = false })
  }
  next()
  const timer = setInterval(next, everyMs)
  return () => clearInterval(timer)
}
