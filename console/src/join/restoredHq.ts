/**
 * HQ restored from its backup onto another machine: the Fleet Console came back with it, and still knows the machine HQ
 * was lost on. The machine that HQ and this Fleet Console run on now joins by itself, by a code only that machine can
 * ask for, and takes the other's place, which leaves the fleet: HQ refuses it if it ever comes back.
 */
import { formatFingerprint } from '@agenthix/core'
import { listedAs, type PinnedHost } from '../state/hosts'
import type { JoinDeps } from './joins'

/** Read before the new machine is pinned, which takes the mark of HQ's machine. */
export const lostHqMachines = (deps: Pick<JoinDeps, 'hosts'>, fingerprint: string): PinnedHost[] =>
  deps.hosts.list().filter(h => h.hqMachine === true && h.fingerprint !== fingerprint)

export async function replaceLost(deps: Pick<JoinDeps, 'hosts' | 'link' | 'activity'>, lost: readonly PinnedHost[], machineName: string): Promise<void> {
  for (const old of lost) {
    try {
      await deps.link.call('host.disconnect', { hostId: old.hostId })
    } catch (err) {
      // Still listed, without the mark, so a fleet admin can disconnect it.
      console.error(`[console] ${old.machineName}, which HQ was lost on, could not be disconnected:`, err instanceof Error ? err.message : err)
      continue
    }
    deps.hosts.remove(old.fingerprint)
    await deps.activity.record(null, 'site.disconnected', `${listedAs(old)} (${formatFingerprint(old.fingerprint)}): HQ was restored onto ${machineName}`, true)
  }
}
