/**
 * What a site put on a machine that is out of it by now. The machine is asked to clear it until it has: it may have been
 * away, or busy, or still run a Computer whose work nobody chose to lose, for which it refuses.
 */
import { ask, Refused, type SiteMachinesDeps } from './siteMachines'

const asking = new Map<string, Promise<boolean>>()

async function askToClear(deps: SiteMachinesDeps, fingerprint: string): Promise<boolean> {
  const { membershipId, loseComputers, by } = deps.hosts.byFingerprint(fingerprint)!.leftBehind!
  const still = () => {
    const its = deps.hosts.byFingerprint(fingerprint)?.leftBehind
    return its?.membershipId === membershipId ? its : null
  }
  const problem = await ask(deps, fingerprint, { op: 'cluster.leave', membershipId, ...(loseComputers ? { loseComputers } : {}) }, { kind: 'fleetAdmin', ...by }, () => !!still())
    .then(() => null, (err: unknown) => ({ says: err instanceof Refused ? err.message : undefined }))
  const its = still()
  if (its) deps.hosts.update(fingerprint, { leftBehind: problem ? { ...its, problem: problem.says } : undefined })
  return !problem
}

/** Whether nothing of its last site is on it any more. */
export function clearItself(deps: SiteMachinesDeps, fingerprint: string): Promise<boolean> {
  if (!deps.hosts.byFingerprint(fingerprint)?.leftBehind) return Promise.resolve(true)
  const now = asking.get(fingerprint) ?? askToClear(deps, fingerprint).finally(() => asking.delete(fingerprint))
  asking.set(fingerprint, now)
  return now
}

export function clearWhatWasLeft(deps: SiteMachinesDeps, everyMs: number): void {
  setInterval(() => {
    for (const { fingerprint, leftBehind } of deps.hosts.list()) if (leftBehind && !asking.has(fingerprint) && deps.presence.of(fingerprint).online) void clearItself(deps, fingerprint)
  }, everyMs).unref()
}
