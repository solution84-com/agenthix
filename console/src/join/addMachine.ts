/**
 * A further machine for a site that runs on several (ADR-0240): confirmed like any machine, then taken into the site's
 * cluster one signed step at a time (core's host/cluster.ts). The first machine lets it in with a token this Fleet
 * Console passes on sealed and never reads. A step that fails is undone, so no machine's firewall stays open to one
 * that never joined.
 */
import { randomUUID } from 'node:crypto'
import { howFar, type RemovalDeps } from './leaving'
import { clearItself } from './leftBehind'
import { ask, beingDisconnected, beingLetIn, handover, listed, nextPress, tellMembers, type FleetAdmin } from './siteMachines'

const ONLINE_WAIT_MS = 5 * 60_000

type Joining = { fingerprint: string; first: string; by: FleetAdmin }

/** Marked from the start on, so that nothing else is done with the machine meanwhile. */
export async function addMachine(deps: RemovalDeps, joining: Joining, onlineWaitMs = ONLINE_WAIT_MS): Promise<void> {
  const { fingerprint } = joining
  if (handover.open) throw new Error('This Fleet Console is about to move to another machine, so no machine can join a site now. Try again once it has moved, or once the code for that has expired.')
  if (beingDisconnected.has(fingerprint)) throw new Error('The machine is being disconnected, so it can\'t join a site.')
  if (beingLetIn.has(fingerprint)) throw new Error('The machine is being let into a site already.')
  if (beingDisconnected.has(joining.first)) throw new Error("The site's first machine is being disconnected, so no machine can join it.")
  beingLetIn.set(fingerprint, joining.first)
  try {
    await letIn(deps, joining, onlineWaitMs)
  } finally { beingLetIn.delete(fingerprint) }
}

async function letIn(deps: RemovalDeps, { fingerprint, first, by }: Joining, onlineWaitMs: number): Promise<void> {
  const joining = deps.hosts.byFingerprint(fingerprint)
  const to = deps.hosts.byFingerprint(first)
  if (!joining || !to) throw new Error("The machine, or the site's first one, is no longer connected to this Fleet Console.")
  if (!deps.presence.of(first).online) throw new Error(`${to.machineName}, the site's first machine, is not answering, so no machine can join it now.`)
  if (!(await deps.presence.waitOnline(fingerprint, onlineWaitMs))) throw new Error(`${joining.machineName} has not connected to HQ yet. Check it, then try again.`)

  const joined = () => deps.activity.record(by.userId, 'machine.joined', `${joining.machineName}, to ${to.siteName || to.machineName}`, true)
  // Tried once more: what the last try left is out first, or the site would keep it under an id nobody has.
  if (joining.memberOf) {
    const far = await howFar(deps, fingerprint)
    // The last try went through after all, and what runs on it since keeps it there.
    if ('stays' in far) return joined()
    if (!('out' in far)) throw new Error(`${joining.machineName} is still being taken out of the site after the last try. Try again in a minute.`)
  }
  if (!(await clearItself(deps, fingerprint))) {
    throw new Error(deps.hosts.byFingerprint(fingerprint)?.leftBehind?.problem ?? `${joining.machineName} has not cleared what its last site put on it yet. Try again in a minute.`)
  }

  const machine = await ask(deps, fingerprint, { op: 'cluster.check' }, by)
  const membershipId = randomUUID()
  // Written down as one to take back before the site is asked, so that a joining that ends half-way leaves nothing behind.
  deps.hosts.update(fingerprint, {
    memberOf: { first, id: membershipId, node: null }, pressed: nextPress(deps.hosts.byFingerprint(fingerprint) ?? joining), told: undefined, staying: undefined, couldNotLeave: undefined, unsaved: undefined,
    leaving: { by: { userId: by.userId, name: by.name }, since: new Date().toISOString(), projects: 0, runs: 0, computers: 0, neverJoined: true },
  })
  try {
    const { node, invite, machines } = await ask(deps, first, { op: 'cluster.admit', peerIdentity: joining.identity, membershipId, machine }, by)
    deps.hosts.update(first, listed(machines, by))
    deps.hosts.update(fingerprint, { memberOf: { first, id: membershipId, node } })
    await tellMembers(deps, first, by)
    await ask(deps, fingerprint, { op: 'cluster.join', peerIdentity: to.identity, invite, machines }, by)
    deps.hosts.update(fingerprint, { told: machines })
    await ask(deps, first, { op: 'cluster.welcome', membershipId }, by)
    deps.hosts.update(fingerprint, { leaving: undefined })
  } catch (err) {
    // Not confirmed, it is asked about again like any other removal.
    await howFar(deps, fingerprint).catch(() => {})
    throw err
  }
  await joined()
}
