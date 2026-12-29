/**
 * Disconnecting a machine in the Fleet Console (spec §6): hq forgets its site's credential (`site.remove`) and its
 * machine credential (`host.disconnect`, after which hq closes its link with `revoke`), and the console unpins it,
 * so nothing more is sealed to it or accepted from it. The machine's own `console disconnect` works without any of
 * this. Announced. The machine stays listed as disconnected until a fleet admin removes it from the list — unless it
 * had left by itself, when removing it is all that was left to do.
 *
 * Never the machine that carries hq, by this Fleet Console's own mark: hq and its default site move first, and never
 * a machine that takes part in a move under way.
 */
import { formatFingerprint, type HostActor } from '@agenthix/core'
import type { Activity } from '../activity'
import type { HqLink } from '../hq/link'
import { listedAs, type PinnedHosts } from '../state/hosts'
import type { Moves } from '../move/moves'
import { beingDisconnected, beingLetIn, membersOf } from '../join/siteMachines'
import { foundInASite } from '../join/whoIsIn'
import type { HostCommands } from './commands'
import type { Presence } from './presence'

export type DisconnectResult = { done: true } | { done: false; status: 404 | 409; message: string }

type Deps = { link: HqLink; hosts: PinnedHosts; presence: Presence; activity: Activity; moves: Pick<Moves, 'of'>; commands: HostCommands }

/** One that is being let into a site is none of its machines yet, and its site would keep it with nobody to take it out. */
export async function disconnectHost(deps: Deps, fingerprint: string, by: HostActor & { kind: 'fleetAdmin' }): Promise<DisconnectResult> {
  if (beingLetIn.has(fingerprint)) {
    return { done: false, status: 409, message: `${deps.hosts.byFingerprint(fingerprint)?.machineName ?? 'The machine'} is being let into a site now. Wait for that to end, then try again. Nothing was changed.` }
  }
  const joins = [...beingLetIn].find(([, first]) => first === fingerprint)?.[0]
  if (joins) {
    return { done: false, status: 409, message: `${deps.hosts.byFingerprint(joins)?.machineName ?? 'A machine'} is being let into its site now. Wait for that to end, then try again. Nothing was changed.` }
  }
  beingDisconnected.add(fingerprint)
  try {
    return await disconnect(deps, fingerprint, by)
  } finally { beingDisconnected.delete(fingerprint) }
}

async function disconnect(
  deps: Deps,
  fingerprint: string,
  by: HostActor & { kind: 'fleetAdmin' },
): Promise<DisconnectResult> {
  const host = deps.hosts.byFingerprint(fingerprint)
  if (!host) return { done: false, status: 404, message: 'That machine is not connected to this Fleet Console.' }
  if (host.hqMachine) {
    return {
      done: false, status: 409,
      message: `${host.machineName} carries HQ, so it cannot be disconnected. To retire this machine, move HQ first, with Move HQ… on HQ's page.`,
    }
  }
  if (deps.moves.of(fingerprint)) {
    return {
      done: false, status: 409,
      message: `${host.machineName} takes part in a move that is under way, so it cannot be disconnected. Cancel the move first, or wait for it to end. Nothing was changed.`,
    }
  }
  const further = membersOf(deps.hosts, fingerprint)
  if (further.length || host.memberOf) {
    return {
      done: false, status: 409,
      message: further.length
        ? `${host.machineName} is the first of its site's machines, so it cannot be disconnected while the site has others: ${further.map(m => m.machineName).join(', ')}. Remove those from the site first. Nothing was changed.`
        : `${host.machineName} is one of a site's machines. Remove it from the site first, then disconnect it. Nothing was changed.`,
    }
  }
  // One that joined a site after the backup this Fleet Console was restored from.
  const site = host.executionSiteId ? null : await foundInASite(deps, fingerprint, by)
  if (site) {
    return { done: false, status: 409, message: `${host.machineName} is one of the machines of ${site}, which this Fleet Console did not know. Its page shows it now. Remove it from the site first, then disconnect it. Nothing was changed.` }
  }
  const leftByItself = deps.presence.of(fingerprint).leftAt !== null
  if (host.executionSiteId) {
    await deps.link.call('site.remove', { executionSiteId: host.executionSiteId })
    deps.hosts.update(fingerprint, { executionSiteId: null })
  }
  await deps.link.call('host.disconnect', { hostId: host.hostId })
  deps.hosts.remove(fingerprint)
  deps.presence.forget(fingerprint)
  if (!leftByItself) {
    deps.hosts.disconnected.add({
      fingerprint, machineName: host.machineName, siteName: host.siteName, by: { userId: by.userId, name: by.name },
    })
  }
  await deps.activity.record(
    by.userId, 'site.disconnected', `${listedAs(host)} (${formatFingerprint(fingerprint)})`, true,
  )
  return { done: true }
}
