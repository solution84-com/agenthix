/** A site that runs on several machines (ADR-0240), as this Fleet Console asks them: one signed request at a time. */
import type { HostActor, HostOperation, HostRequest, HostResults } from '@agenthix/core'
import type { Activity } from '../activity'
import { HostCommandError, type HostCommands } from '../hosts/commands'
import type { Presence } from '../hosts/presence'
import { HqUnavailableError } from '../hq/link'
import type { PinnedHost, PinnedHosts } from '../state/hosts'

export type FleetAdmin = HostActor & { kind: 'fleetAdmin' }
export type SiteMachinesDeps = { hosts: PinnedHosts; commands: HostCommands; presence: Presence; activity: Activity }

/** A machine's own no, in its words. */
export class Refused extends Error {
  constructor(readonly code: string, message: string) { super(message) }
}

/** What was asked may have been carried out, or may still be. */
export class OutcomeUnknown extends Error {}

/** The Fleet Console had no link to hq to send it by. */
class NotSent extends HqUnavailableError {}

export type Ended = 'neverSent' | 'busy' | 'refused' | 'unknownId' | 'notKnown'

/**
 * What a request to a site's machine that was not simply done came to. The one place that decides it, for every caller:
 * `neverSent` and `busy` began nothing, `refused` is the machine's own no, `unknownId` means that the site has no machine by
 * that joining, and after anything else, a step that failed half-way included, how it ended is not known.
 */
export function howItEnded(err: unknown): Ended {
  if (err instanceof Refused) return err.code === 'busy' ? 'busy' : err.code === 'not_found' ? 'unknownId' : err.code === 'failed' ? 'notKnown' : 'refused'
  if (err instanceof NotSent) return 'neverSent'
  return err instanceof HostCommandError && err.code !== 'no_answer' ? 'neverSent' : 'notKnown'
}

export async function ask<O extends HostOperation>(deps: SiteMachinesDeps, fingerprint: string, request: HostRequest & { op: O }, by: HostActor, wanted?: () => boolean): Promise<HostResults[O]> {
  const answer = await deps.commands.send(fingerprint, request, by, wanted).catch((err: unknown) => {
    throw err instanceof HqUnavailableError ? new NotSent(err.message) : err
  })
  if (!answer.ok) throw new Refused(answer.refusal.code, answer.refusal.message)
  return answer.result as HostResults[O]
}

/** The machines being let in now, each with the first machine of its site (join/addMachine.ts): none is one of its site's before that has ended. */
export const beingLetIn = new Map<string, string>()
/** The machine being let in now by the site whose first machine is `first`. */
export const beingLetInTo = (first: string): string | undefined => [...beingLetIn].find(([, to]) => to === first)?.[0]
/** The machines being disconnected now, which can't be let in meanwhile. */
export const beingDisconnected = new Set<string>()
/** A new Fleet Console may take over any moment (handover/outgoing.ts), which could not tell a joining under way from one that failed. */
export const handover = { open: false }

/** The machines that joined the site whose first machine is `first`. */
export const membersOf = (hosts: PinnedHosts, first: string): PinnedHost[] => hosts.list().filter(h => h.memberOf?.first === first && !beingLetIn.has(h.fingerprint))

/** Higher than any press before it, whatever the clock did meanwhile. */
export const nextPress = (h: Pick<PinnedHost, 'pressed'>): number => Math.max(Date.now(), (h.pressed ?? 0) + 1)

async function tell(deps: SiteMachinesDeps, { fingerprint, machineName }: PinnedHost, machines: string[], by: HostActor): Promise<void> {
  await ask(deps, fingerprint, { op: 'cluster.members', machines }, by)
    .then(() => deps.hosts.update(fingerprint, { told: machines }))
    .catch(err => console.error(`[console] ${machineName} was not told of the site's machines:`, err instanceof Error ? err.message : err))
}

/** Tells each machine that joined the addresses of all of them. One that this misses is told later (`keepMembersTold`). */
export async function tellMembers(deps: SiteMachinesDeps, first: string, by: HostActor): Promise<void> {
  const machines = deps.hosts.byFingerprint(first)?.machines
  if (!machines) return
  await Promise.all(membersOf(deps.hosts, first).filter(m => !m.leaving?.neverJoined && deps.presence.of(m.fingerprint).online).map(m => tell(deps, m, machines, by)))
}

/** Who is in a site and at which addresses, as its first machine says. What this Fleet Console has of that may be older than the site, after a restore of its own. */
export async function askWhoIsIn(deps: SiteMachinesDeps, first: string, by: FleetAdmin): Promise<HostResults['cluster.machines']> {
  const its = await ask(deps, first, { op: 'cluster.machines' }, by)
  if (deps.hosts.byFingerprint(first)?.machines?.join() !== its.machines.join()) deps.hosts.update(first, listed(its.machines, by))
  return its
}

const TOLD_EVERY_MS = 15_000

/** Tells a machine that comes back what the site's machines are, and one that missed a change until it has it. */
export function keepMembersTold(deps: SiteMachinesDeps, everyMs = TOLD_EVERY_MS): void {
  const telling = new Set<string>()
  const see = (m: PinnedHost, always: boolean) => {
    const { machines, machinesBy } = (m.memberOf && deps.hosts.byFingerprint(m.memberOf.first)) || {}
    if (!machines || !machinesBy || telling.has(m.fingerprint) || (!always && m.told?.join() === machines.join())) return
    telling.add(m.fingerprint)
    void askWhoIsIn(deps, m.memberOf!.first, { kind: 'fleetAdmin', ...machinesBy }).then(its => tell(deps, m, its.machines, { kind: 'fleetAdmin', ...machinesBy }), () => deps.hosts.update(m.fingerprint, { told: undefined })).finally(() => telling.delete(m.fingerprint))
  }
  deps.presence.onChange((fingerprint, now, before) => {
    const m = deps.hosts.byFingerprint(fingerprint)
    if (m && !m.leaving?.neverJoined && now.online && !before.online) see(m, true)
  })
  setInterval(() => {
    for (const m of deps.hosts.list()) if (m.memberOf && !m.leaving?.neverJoined && deps.presence.of(m.fingerprint).online) see(m, false)
  }, everyMs).unref()
}

export const listed = (machines: string[], by: FleetAdmin) => ({ machines, machinesBy: { userId: by.userId, name: by.name } })

