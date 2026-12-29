/** What a fleet admin asks of a site's further machine: to leave its site, or to stay. How it goes on is leaving.ts's. */
import type { HomesPlan, OlderCopyOnIt } from '@agenthix/core'
import type { PinnedHost } from '../state/hosts'
import type { MayLose } from '../state/removal'
import { howFar, sameComputer, type HowFar, type RemovalDeps } from './leaving'
import { ask, beingLetIn, howItEnded, nextPress, OutcomeUnknown, Refused, type FleetAdmin, type SiteMachinesDeps } from './siteMachines'
import { inSiteNow, takeOver } from './whoIsIn'

export function member(deps: SiteMachinesDeps, fingerprint: string): PinnedHost & Required<Pick<PinnedHost, 'memberOf'>> {
  const machine = deps.hosts.byFingerprint(fingerprint)
  if (!machine?.memberOf) throw new Error("That machine is not one of a site's further machines.")
  if (beingLetIn.has(fingerprint)) throw new Refused('busy', `${machine.machineName} is being let into its site now. Try again when that has ended.`)
  return { ...machine, memberOf: machine.memberOf }
}

/** `loseComputers`: those whose work the person was told can't be saved, with the reason they were shown, and chose to lose. */
type Asked = { fingerprint: string; by: FleetAdmin; loseComputers?: MayLose[] }

/** The presses that were put back, since nothing was begun for them: by membership and number. */
const neverBegun = new Set<string>()

/** It stays in the fleet, with nothing on it, until it is disconnected. */
export async function removeMachine(deps: RemovalDeps, { fingerprint, by, loseComputers }: Asked): Promise<HowFar> {
  const machine = member(deps, fingerprint)
  const { leaving, staying, couldNotLeave, unsaved } = machine
  // One that is leaving already is asked about once more: that is no new press.
  const pressed = leaving ? machine.pressed : nextPress(machine)
  if (!leaving) {
    // Only what its page names now can be chosen: another fleet admin's may show how it stood before.
    const mayLose = (unsaved ?? []).filter(c => loseComputers?.some(sameComputer(c))).map(({ id, silent }) => ({ id, silent }))
    deps.hosts.update(fingerprint, {
      pressed, staying: undefined, couldNotLeave: undefined, unsaved: undefined,
      leaving: { by: { userId: by.userId, name: by.name }, since: new Date().toISOString(), projects: 0, runs: 0, computers: 0, ...(mayLose.length ? { mayLose } : {}) },
    })
  }
  return howFar(deps, fingerprint).then((far) => {
    const now = deps.hosts.byFingerprint(fingerprint)
    // It joined one under way that then never reached the site, and was put back by whoever pressed first.
    if ('stays' in far && now?.memberOf && neverBegun.has(`${now.memberOf.id} ${pressed}`)) throw new Refused('busy', 'The site was not reached, so nothing was begun.')
    return far
  }, (err: unknown) => {
    const now = deps.hosts.byFingerprint(fingerprint)
    // The site said no, or something was pressed since.
    if (!now?.leaving || now.pressed !== pressed) throw err
    if (!leaving && !now.leaving.answeredAt && ['neverSent', 'busy'].includes(howItEnded(err))) {
      neverBegun.add(`${machine.memberOf.id} ${pressed}`)
      deps.hosts.update(fingerprint, { leaving: undefined, staying, couldNotLeave, unsaved })
      throw err
    }
    // It is asked about again, so it may go all the same.
    throw new OutcomeUnknown(err instanceof Error ? err.message : 'How far the machine is was not said.')
  })
}

/**
 * One that was to leave stays: what moved off it stays where it is now. It counts from the press on, whether or not the
 * site can confirm it yet, which its page says.
 */
export async function keepMachine(deps: RemovalDeps, { fingerprint, by }: { fingerprint: string; by: FleetAdmin }): Promise<HowFar | { staying: true }> {
  const machine = member(deps, fingerprint)
  if (machine.leaving?.neverJoined) throw new Refused('conflict', `${machine.machineName} did not finish joining, so it can't stay. Add it again once it is out.`)
  deps.hosts.update(fingerprint, {
    pressed: nextPress(machine), leaving: undefined, couldNotLeave: undefined, unsaved: undefined,
    staying: { by: { userId: by.userId, name: by.name }, since: new Date().toISOString() },
  })
  return howFar(deps, fingerprint).catch((err: unknown) => {
    console.error('[console] a machine that is to stay in its site has not been confirmed:', err instanceof Error ? err.message : err)
    return { staying: true }
  })
}

/** The projects whose files it keeps and the Computers that run on it, by their ids in hq. */
export async function whatIsOn(deps: SiteMachinesDeps, { fingerprint, by }: { fingerprint: string; by: FleetAdmin }): Promise<{ projects: string[]; computers: string[]; plan?: HomesPlan; older?: OlderCopyOnIt[] }> {
  const machine = member(deps, fingerprint)
  const { first, id } = machine.memberOf
  if (!deps.hosts.byFingerprint(first)) return { projects: [], computers: [] }
  return ask(deps, first, { op: 'cluster.holds', membershipId: id }, by).catch(async (err: unknown) => {
    if (howItEnded(err) !== 'unknownId') throw err
    const now = await inSiteNow(deps, first, fingerprint, by)
    // Its site's first machine doesn't know it, as after a restore on a new one, so it holds nothing of the site's.
    if (!now) return { projects: [], computers: [] }
    const its = deps.hosts.byFingerprint(fingerprint)
    if (its?.memberOf?.id === id) takeOver(deps, its, first, now)
    return ask(deps, first, { op: 'cluster.holds', membershipId: now.id }, by)
  })
}
