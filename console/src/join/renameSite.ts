/**
 * A site's own name, changed on its page: first in HQ, which refuses one that another site has, then on the machine that
 * carries it, for its command line and its backups. When the machine doesn't take it, HQ is given the old name back.
 */
import { HostCommandError } from '../hosts/commands'
import { HqCallError, HqUnavailableError, type HqLink } from '../hq/link'
import { ask, howItEnded, OutcomeUnknown, type SiteMachinesDeps } from './siteMachines'
import type { FleetAdmin } from './joins'
import { siteNameTaken } from './names'

/** The name itself is refused: another site has it. */
export class NameTaken extends Error {}

/** By site (HQ's own: by machine), the name it had before a rename whose answer never came: its figures may bring the new one meanwhile. */
const notAnnounced = new Map<string, string>()

export async function renameSite(deps: SiteMachinesDeps & { link: HqLink }, { fingerprint, name, by }: { fingerprint: string; name: string; by: FleetAdmin }): Promise<void> {
  const host = deps.hosts.byFingerprint(fingerprint)
  if (!host || !(host.hqMachine || host.executionSiteId)) throw new Error('That machine carries no site to rename.')
  if (!deps.presence.of(fingerprint).online) throw new HostCommandError('undeliverable', `${host.machineName} is not answering, so its site can't be renamed now. Nothing was changed.`)
  const taken = siteNameTaken(deps.hosts, fingerprint, name)
  if (taken) throw new NameTaken(taken)

  const executionSiteId = host.hqMachine ? null : host.executionSiteId
  const site = executionSiteId ?? fingerprint
  await deps.link.call('site.rename', { executionSiteId, name }).catch((err: unknown) => {
    if (err instanceof HqUnavailableError) throw new OutcomeUnknown(err.message)
    throw err instanceof HqCallError && err.code === 'not_allowed' ? new NameTaken(err.message) : err
  })
  try {
    await ask(deps, fingerprint, { op: 'site.name', name }, by)
  } catch (err) {
    if (howItEnded(err) === 'notKnown' && !notAnnounced.has(site)) notAnnounced.set(site, host.siteName)
    await deps.link.call('site.rename', { executionSiteId, name: host.siteName }).catch(() => {
      throw new OutcomeUnknown(`${err instanceof Error ? err.message : 'The machine did not take the name.'} HQ was not given the old name back.`)
    })
    throw err
  }
  deps.hosts.update(fingerprint, { siteName: name })
  // The same name again puts HQ and the machine right where only one of them has it.
  const was = notAnnounced.get(site) ?? host.siteName
  notAnnounced.delete(site)
  if (name !== was) await deps.activity.record(by.userId, 'site.renamed', `${was} is now called ${name}`, true)
}
