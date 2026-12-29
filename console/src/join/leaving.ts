/**
 * A site's further machine on its way out, or to stay after all, by the rule in host-management.md (*Taking a machine
 * out*): what was pressed last is written down, and the site's first machine is asked until it says how that ended.
 * Its projects move first, which can take hours. The Computers on it come last: hq releases them, each once its work is
 * saved. Where one's can't be, the machine stays, and a fleet admin may choose to lose that work.
 */
import type { ConsoleLinkErrorCode, HostResults, MachineLeaving, MachineStays } from '@agenthix/core'
import { HqCallError, type HqLink } from '../hq/link'
import type { PinnedHost } from '../state/hosts'
import type { Leaving, MayLose, Staying, UnsavedComputer } from '../state/removal'
import { clearItself, clearWhatWasLeft } from './leftBehind'
import { holdsNow, movingOff, nowMoving } from './movingOff'
import { projectNames } from './projectNames'
import { ask, beingLetIn, howItEnded, listed, nextPress, Refused, tellMembers, type FleetAdmin, type SiteMachinesDeps } from './siteMachines'
import { inSiteNow, joinedSince, takeOver } from './whoIsIn'

/** hq is told of the Computers. */
export type RemovalDeps = SiteMachinesDeps & { link: HqLink }

const AGAIN_MS = 15_000

export const siteOf = (deps: SiteMachinesDeps, first: string) => {
  const to = deps.hosts.byFingerprint(first)
  return to?.siteName || to?.machineName || 'its site'
}

/** `out`: it is none of the site's machines now; `left` says whether it cleared what the site put on it. */
export type Out = { out: true; left: boolean }
export type HowFar = Out | { leaving: { projects: number; runs: number; computers: number } } | { stays: true }

type Member = PinnedHost & Required<Pick<PinnedHost, 'memberOf'>>
/** One press about one membership. Whatever comes back for it counts only while it is still the last one. */
type Press = { fingerprint: string; membershipId: string; pressed: number }

const at = (deps: SiteMachinesDeps, { fingerprint, membershipId, pressed }: Press): Member | null => {
  const h = deps.hosts.byFingerprint(fingerprint)
  return h?.memberOf?.id === membershipId && h.pressed === pressed ? { ...h, memberOf: h.memberOf } : null
}
const isOut = (deps: SiteMachinesDeps, { fingerprint, membershipId }: Press) => deps.hosts.byFingerprint(fingerprint)?.memberOf?.id !== membershipId
/** How it is once `isOut`: out, unless it is in by another joining since. */
function outNow(deps: SiteMachinesDeps, { fingerprint }: Pick<Press, 'fingerprint'>): Out {
  const machine = deps.hosts.byFingerprint(fingerprint)
  if (machine?.memberOf) throw new Refused('conflict', joinedSince(machine))
  return { out: true, left: !machine?.leftBehind }
}
const actor = (its: Leaving | Staying): FleetAdmin => ({ kind: 'fleetAdmin', ...its.by })

/** One question at a time about a press, so that its steps are not done twice. A later press waits for none of them. */
const turns = new Map<string, Promise<unknown>>()
const turnOf = ({ membershipId, pressed }: Press) => `${membershipId} ${pressed}`
function inTurn<T>(press: Press, work: () => Promise<T>): Promise<T> {
  const key = turnOf(press)
  const mine = (turns.get(key) ?? Promise.resolve()).then(work)
  const done = mine.catch(() => {}).finally(() => { if (turns.get(key) === done) turns.delete(key) })
  turns.set(key, done)
  return mine
}

/** Asks how the last press about a machine stands, and carries it on from there. A failure leaves it to be asked again. */
export async function howFar(deps: RemovalDeps, fingerprint: string): Promise<HowFar> {
  const { memberOf, pressed } = deps.hosts.byFingerprint(fingerprint) ?? {}
  if (!memberOf) return outNow(deps, { fingerprint })
  // Nothing was ever pressed about it.
  if (!pressed) return { stays: true }
  const press = { fingerprint, membershipId: memberOf.id, pressed }
  return inTurn(press, async () => {
    const machine = at(deps, press)
    try {
      if (machine?.leaving) return await askToLeave(deps, press)
      if (machine?.staying) return await askToStay(deps, press)
    } catch (err) {
      await noted(deps, press, err)
      throw err
    }
    return isOut(deps, press) ? outNow(deps, press) : { stays: true }
  })
}

/**
 * The site's own no ends a leaving, and the machine's page says why. Anything else leaves how far it is unknown, and so
 * does a no to taking back a joining: the machine never was one of the site's, and must not become one by that. A site
 * locked for an upgrade or a restore says no to everything, and carries on with the leaving once it is unlocked.
 */
async function noted(deps: SiteMachinesDeps, press: Press, err: unknown): Promise<void> {
  const machine = at(deps, press)
  if (!machine) return
  const { leaving, staying, machineName, memberOf } = machine
  const problem = err instanceof Refused ? err.message : undefined
  if (staying) return deps.hosts.update(press.fingerprint, { staying: { ...staying, problem } })
  if (!leaving) return
  const locked = howItEnded(err) === 'refused' && !!leaving.answeredAt && await isLocked(deps, memberOf.first, actor(leaving))
  if (!at(deps, press)) return
  if (howItEnded(err) !== 'refused' || leaving.neverJoined || locked) return deps.hosts.update(press.fingerprint, { leaving: { ...leaving, problem } })
  deps.hosts.update(press.fingerprint, { leaving: undefined, couldNotLeave: problem, unsaved: undefined })
  await deps.activity.record(leaving.by.userId, 'machine.couldNotLeave', `${machineName}, from ${siteOf(deps, memberOf.first)}`, true)
}

async function isLocked(deps: SiteMachinesDeps, first: string, by: FleetAdmin): Promise<boolean> {
  await ask(deps, first, { op: 'figures.read' }, by).catch(() => {})
  return !!deps.presence.of(first).figures?.lock
}

async function askToStay(deps: RemovalDeps, press: Press): Promise<HowFar> {
  const { machineName, memberOf: { first }, staying } = at(deps, press)!
  // The site's first machine gone from the fleet leaves nobody to ask.
  if (deps.hosts.byFingerprint(first)) {
    const answer = await ask(deps, first, { op: 'cluster.keep', membershipId: press.membershipId, pressed: press.pressed }, actor(staying!), () => !!at(deps, press))
    if ('machines' in answer) return goesOut(deps, press, answer.machines, actor(staying!))
    if (!at(deps, press)) return { stays: true }
  }
  deps.hosts.update(press.fingerprint, { staying: undefined })
  if (!staying!.byItself) await deps.activity.record(staying!.by.userId, 'machine.kept', `${machineName}, in ${siteOf(deps, first)}`, true)
  return { stays: true }
}

export const sameComputer = (c: MayLose) => (m: MayLose) => m.id === c.id && m.silent === c.silent

async function askToLeave(deps: RemovalDeps, press: Press): Promise<HowFar> {
  const { fingerprint, membershipId, pressed } = press
  const { machineName, memberOf: { first }, leaving } = at(deps, press)!
  const by = actor(leaving!)
  const { since, answeredAt, neverJoined } = leaving!
  let mayLose = leaving!.mayLose ?? []
  const what = `${machineName}, from ${siteOf(deps, first)}`
  // The site's first machine gone from the fleet leaves nobody to ask, and must not hold this one here.
  if (!deps.hosts.byFingerprint(first)) return goesOut(deps, press, null, by)

  const asked = (lose: string[] = []): Promise<HostResults['cluster.remove']> =>
    ask(deps, first, { op: 'cluster.remove', membershipId, pressed, ...(lose.length ? { loseComputers: lose } : {}) }, by, () => !!at(deps, press))
  const follow = async (its: MachineLeaving, hqAway?: boolean): Promise<HowFar> => {
    const { projects, runs, computers, moving, oldCopies, backingUp } = its
    const of = { first, membershipId, by }
    const [list, now] = await Promise.all([movingOff(deps, of, at(deps, press)?.leaving ?? {}, projects), moving && nowMoving(deps, of, moving)])
    if (!at(deps, press)) return { stays: true }
    deps.hosts.update(fingerprint, {
      leaving: {
        by: leaving!.by, since, projects, runs, computers: computers.length, answeredAt: new Date().toISOString(),
        ...(now ? { moving: now } : {}), ...(list ? { its: list } : {}),
        ...(oldCopies ? { oldCopies } : {}), ...(backingUp ? { backingUp } : {}),
        ...(mayLose.length ? { mayLose } : {}), ...(hqAway ? { hqAway } : {}), ...(neverJoined ? { neverJoined } : {}),
      },
    })
    return { leaving: { projects, runs, computers: computers.length } }
  }

  let answer = await asked()
  if ('leaving' in answer) {
    if (!at(deps, press)) return { stays: true }
    // It answers after all, so its work can be saved. Should it go silent again, that is asked about again.
    if (answer.leaving.answers) mayLose = mayLose.filter(m => !m.silent)
    await follow(answer.leaving)
    if (!answeredAt && !neverJoined) await deps.activity.record(by.userId, mayLose.length ? 'machine.leavingAnyway' : 'machine.leaving', what, true)
    if (!at(deps, press)) return { stays: true }
    const { unsaved: cannot, hqAway, refused } = await release(deps, answer.leaving, since, by)
    if (!at(deps, press)) return { stays: true }
    // What was chosen some time ago may be saved after all, so each is lost only while what the person was told is still so.
    const notChosen = cannot.filter(c => !mayLose.some(sameComputer(c)))
    if (refused || notChosen.length) {
      const whose = cannot.length === 1 ? "A Computer on it couldn't save its work." : `${cannot.length} Computers on it couldn't save their work.`
      deps.hosts.update(fingerprint, {
        pressed: nextPress({ pressed }), leaving: undefined, staying: { by: leaving!.by, since: new Date().toISOString(), byItself: true },
        couldNotLeave: refused ?? whose, unsaved: refused ? undefined : cannot,
      })
      await deps.activity.record(by.userId, 'machine.couldNotLeave', what, true)
      // Not confirmed, it is asked again like any *Keep it in the site*.
      return howFar(deps, fingerprint).catch(() => ({ stays: true }))
    }
    if (cannot.length) answer = await asked(cannot.map(c => c.id))
    if ('leaving' in answer) return at(deps, press) ? follow(answer.leaving, hqAway) : { stays: true }
  }
  if ('stays' in answer) return staysFor(deps, press, answer.stays, by)
  return goesOut(deps, press, answer.machines, by)
}

/** A project could not be moved, so the machine is in its site as before. Those that moved stay where they are now. */
async function staysFor(deps: RemovalDeps, press: Press, { project, why }: MachineStays, by: FleetAdmin): Promise<HowFar> {
  const first = at(deps, press)?.memberOf.first
  if (!first) return { stays: true }
  const [names, holds] = await Promise.all([projectNames(deps, [project], by), holdsNow(deps, { first, membershipId: press.membershipId, by })])
  const machine = at(deps, press)
  if (!machine) return { stays: true }
  const name = names.get(project) ?? 'A project on it'
  // It may already be kept elsewhere, with only its old copy left here.
  const said = holds?.projects.includes(project) ? `${name} is still on ${machine.machineName}, unlocked, and people can work in it. It ${why}` : `${name} ${why}`
  deps.hosts.update(press.fingerprint, { leaving: undefined, couldNotLeave: said, unsaved: undefined })
  await deps.activity.record(by.userId, 'machine.couldNotLeave', `${machine.machineName}, from ${siteOf(deps, machine.memberOf.first)}`, true)
  return { stays: true }
}

/**
 * What the site says of a machine that is out holds for every press about it, also for one that another came after. It is
 * said of the id: when the site has the same machine by another, that one is taken over, and nothing is removed.
 */
async function goesOut(deps: RemovalDeps, press: Press, machines: string[] | null, by: FleetAdmin): Promise<HowFar> {
  const { fingerprint, membershipId } = press
  if (isOut(deps, press)) return outNow(deps, press)
  const { first } = deps.hosts.byFingerprint(fingerprint)!.memberOf!
  const now = machines && await inSiteNow(deps, first, fingerprint, by)
  if (isOut(deps, press)) return outNow(deps, press)
  const machine = deps.hosts.byFingerprint(fingerprint)!
  const { machineName, leaving } = machine
  if (now) {
    takeOver(deps, machine, first, now)
    if (!leaving) return howFar(deps, fingerprint)
    await deps.activity.record(by.userId, 'machine.couldNotLeave', `${machineName}, from ${siteOf(deps, first)}`, true)
    throw new Refused('conflict', joinedSince(machine))
  }
  if (machines) deps.hosts.update(first, listed(machines, by))
  deps.hosts.update(fingerprint, {
    memberOf: undefined, leaving: undefined, staying: undefined, couldNotLeave: undefined, unsaved: undefined, told: undefined,
    leftBehind: { membershipId, by: { userId: by.userId, name: by.name }, since: new Date().toISOString(), ...(leaving?.mayLose ? { loseComputers: leaving.mayLose.map(m => m.id) } : {}) },
  })
  // One that doesn't answer keeps what it has, which reaches nothing: the other machines are closed to it.
  const [left] = await Promise.all([
    clearItself(deps, fingerprint),
    tellMembers(deps, first, by),
  ])
  if (!leaving?.neverJoined) await deps.activity.record(by.userId, 'machine.removed', `${machineName}, from ${siteOf(deps, first)}`, true)
  return { out: true, left }
}

/** hq's no that asking again won't change. */
const REFUSED: Partial<Record<ConsoleLinkErrorCode, string>> = {
  unknown_method: "HQ is an older version that can't save the work of a machine's Computers. Upgrade HQ, or release them in their projects first.",
  not_allowed: 'HQ no longer takes the person who asked for this as a fleet admin, so the Computers on it were not released.',
}

/**
 * Has hq release the Computers on it once no project keeps it, so that they go on meanwhile, and says which can't save
 * their work: one whose machine isn't answering, too.
 */
async function release(deps: RemovalDeps, { projects, computers: ids, answers }: MachineLeaving, since: string, by: FleetAdmin): Promise<{ unsaved: UnsavedComputer[]; hqAway?: boolean; refused?: string }> {
  if (!ids.length || (projects && answers)) return { unsaved: [] }
  if (!answers) {
    const named = await deps.link.call('computers.about', { byUserId: by.userId, computerIds: ids }).then(a => a.computers, () => [])
    return { unsaved: ids.map((id) => {
      const its = named.find(c => c.id === id)
      return { id, project: its?.project ?? null, person: its?.person ?? null, why: "The machine isn't answering.", silent: true }
    }) }
  }
  try {
    const { computers } = await deps.link.call('computers.release', { byUserId: by.userId, computerIds: ids, since })
    return { unsaved: computers.flatMap(({ problem, ...c }) => (problem ? [{ ...c, why: problem, silent: false }] : [])) }
  } catch (err) {
    const refused = err instanceof HqCallError ? REFUSED[err.code] : undefined
    if (!refused) console.error('[console] hq did not say how the Computers of a machine that is leaving stand:', err instanceof Error ? err.message : err)
    return { unsaved: [], ...(refused ? { refused } : { hqAway: true }) }
  }
}

/** Asks again about each machine whose last press has not ended, also one from before this Fleet Console started, and what one that is out has not cleared yet. */
export function followLeaving(deps: RemovalDeps, everyMs = AGAIN_MS): void {
  clearWhatWasLeft(deps, everyMs)
  setInterval(() => {
    for (const { fingerprint, machineName, memberOf, pressed, leaving, staying } of deps.hosts.list()) {
      if (!memberOf || !pressed || !(leaving || staying) || beingLetIn.has(fingerprint)) continue
      if (turns.has(turnOf({ fingerprint, membershipId: memberOf.id, pressed }))) continue
      if (deps.hosts.byFingerprint(memberOf.first) && !deps.presence.of(memberOf.first).online) continue
      howFar(deps, fingerprint).catch(err => {
        if (at(deps, { fingerprint, membershipId: memberOf.id, pressed })?.couldNotLeave) return
        console.error(`[console] how far ${machineName} is with ${staying ? 'staying in' : 'leaving'} its site is not known:`, err instanceof Error ? err.message : err)
      })
    }
  }, everyMs).unref()
}
