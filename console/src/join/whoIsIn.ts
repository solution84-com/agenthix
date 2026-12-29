/**
 * Who is in a site, as its first machine says. A Fleet Console restored from a backup may hold the id of an earlier
 * joining, or none, so a machine whose id the site doesn't know is looked for here before it counts as out.
 */
import type { PinnedHost } from '../state/hosts'
import { askWhoIsIn, nextPress, OutcomeUnknown, type FleetAdmin, type SiteMachinesDeps } from './siteMachines'

type Now = { id: string; node: string }

/** The joining by which the site has the machine now; null when it has none. Thrown, it is not known, whatever the reason. */
export async function inSiteNow(deps: SiteMachinesDeps, first: string, fingerprint: string, by: FleetAdmin): Promise<Now | null> {
  const { others } = await askWhoIsIn(deps, first, by).catch((err: unknown) => {
    throw new OutcomeUnknown(err instanceof Error ? err.message : 'The site did not say which machines it has.')
  })
  const its = others.find(o => o.fingerprint === fingerprint)
  return its ? { id: its.membershipId, node: its.node } : null
}

export const joinedSince = ({ machineName }: Pick<PinnedHost, 'machineName'>) =>
  `${machineName} has joined the site again since the time this was about, so nothing was removed. To remove it now, choose Remove from the site once more.`

/**
 * Takes over the joining the site knows. What was asked about the earlier one isn't carried on for this one, which may
 * have projects and Computers nobody was told of: a removal ends, and the site is asked to keep the machine.
 */
export function takeOver(deps: SiteMachinesDeps, host: PinnedHost, first: string, now: Now): void {
  const { leaving, staying } = host
  const asked = leaving ?? staying
  deps.hosts.update(host.fingerprint, {
    memberOf: { first, ...now }, pressed: nextPress(host), told: undefined, leaving: undefined, unsaved: undefined, leftBehind: undefined,
    staying: asked && { by: asked.by, since: new Date().toISOString(), ...(leaving ? { byItself: true } : {}) },
    couldNotLeave: leaving ? joinedSince(host) : undefined,
  })
}

/**
 * The name of the site that has a machine this Fleet Console knows no site of, which is then taken over; null when none
 * that answers has it.
 */
export async function foundInASite(deps: SiteMachinesDeps, fingerprint: string, by: FleetAdmin): Promise<string | null> {
  const firsts = deps.hosts.list().filter(h => h.fingerprint !== fingerprint && !h.memberOf && deps.presence.of(h.fingerprint).online)
  const found = await Promise.all(firsts.map(async first => ({ first, now: await inSiteNow(deps, first.fingerprint, fingerprint, by).catch(() => null) })))
  const its = found.find(f => f.now)
  const host = deps.hosts.byFingerprint(fingerprint)
  if (!its?.now || !host || host.memberOf) return null
  takeOver(deps, host, its.first.fingerprint, its.now)
  return its.first.siteName || its.first.machineName
}
