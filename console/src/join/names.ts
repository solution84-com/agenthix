/**
 * A site has a name of its own, which a fleet admin gives when it is added and changes on its page; its machines keep
 * theirs. Names are labels only — machines are found and trusted by their fingerprints — but two sites of one name are
 * refused, and two machines of one name, or no one could tell them apart.
 */
import { formatFingerprint, sameSiteName, type JoinPurpose } from '@agenthix/core'
import type { PinnedHost, PinnedHosts } from '../state/hosts'

/**
 * The machine in the fleet that already has `name`, other than the one joining (`fingerprint`) and the one it is to
 * take the place of: a move's old machine, or a restore's lost one, which leaves the fleet when it is done. `local`: the
 * machine HQ and this Fleet Console run on joins by itself, so it is in the place of the one that had them.
 */
export function nameTakenBy(hosts: PinnedHosts, purpose: JoinPurpose, fingerprint: string, name: string, local = false): PinnedHost | null {
  const leaving = (h: PinnedHost) =>
    purpose.kind === 'moveHq' || local ? h.hqMachine === true
      : purpose.kind === 'moveSite' || purpose.kind === 'restoreSite' ? h.executionSiteId === purpose.siteId
        : false
  return hosts.list().find(h => h.fingerprint !== fingerprint && sameSiteName(h.machineName, name) && !leaving(h)) ?? null
}

export const nameTakenText = (h: PinnedHost) =>
  `A machine named ${h.machineName} is already in the fleet (${formatFingerprint(h.fingerprint)}), and two machines of the same name cannot be told apart. Give this machine another name, then add it with a new code.`

/** Whether a site other than the one on `fingerprint` has `name`, in words to refuse it with; null when it is free. */
export function siteNameTaken(hosts: PinnedHosts, fingerprint: string, name: string): string | null {
  const taken = hosts.list().find(h => h.fingerprint !== fingerprint && (h.hqMachine === true || h.executionSiteId !== null) && sameSiteName(h.siteName, name))
  return taken ? `A site named ${taken.siteName} is already in the fleet. Choose another name.` : null
}

/** What a move or restore says of the site: "Home now runs on lab-02". */
export const nowRunsOn = (siteName: string, machine: string): string =>
  sameSiteName(siteName, machine) ? `${siteName} now runs on a new machine of the same name` : `${siteName} now runs on ${machine}`
