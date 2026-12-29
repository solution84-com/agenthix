/**
 * What was last asked of a site's further machine, to leave or to stay, kept until its site has said how that ended
 * (host-management.md, *Taking a machine out*).
 */
import { isComputerId, isMembershipId, type MovingNow, type WaitsFor } from '@agenthix/core'

export type Person = { userId: string; name: string }
/** `silent`: its machine isn't answering, so nothing of it can be saved. Otherwise its save fails. */
export type MayLose = { id: string; silent: boolean }

/** A project that is on the machine, or moved off it since it was asked to leave. `bytes`: absent when the site didn't say. `to`: where it went, when that was said. */
export type MovingOff = { id: string; name: string | null; bytes?: number; moved: boolean; to?: string }
/** What is moving off it now. `project`: null for one hq did not name. `to`: by the fleet's name for it. */
export type NowMoving = { id: string; project: string | null; to?: string | null; waitsFor?: WaitsFor; locked?: MovingNow['locked'] }

type Asked = {
  /** The fleet admin who asked. */
  by: Person
  since: string
  /** Why the site could not do it the last time, in its words. Absent when it did not answer. */
  problem?: string
}
/** What is left to move off it first, as the site last said. */
export type Leaving = Asked & {
  projects: number; runs: number; computers: number
  /** When the site last said how far it is; absent until it first has. */
  answeredAt?: string
  /** The Computers whose work a fleet admin chose to lose, each only for the reason they were shown. */
  mayLose?: MayLose[]
  /** hq was not reached the last time, so its Computers wait. */
  hqAway?: boolean
  moving?: NowMoving
  /** Not carried to another Fleet Console, which asks again. */
  its?: MovingOff[]
  /** Projects that moved, and whose old copy is not removed from it yet. */
  oldCopies?: number
  /** Its site is backed up before it goes, being the last beside the first. */
  backingUp?: boolean
  /** It never came to be one of the site's: its joining failed half-way, and is taken back. */
  neverJoined?: boolean
}
/** `byItself`: it could not leave, so nobody pressed *Keep it in the site*. */
export type Staying = Asked & { byItself?: boolean }

/** `project` and `person` are null when hq did not say. */
export type UnsavedComputer = MayLose & { project: string | null; person: string | null; why: string }

/** It is out of its site, and has not cleared what the site put on it yet: for which joining, and which Computers may go with it. */
export type LeftBehind = Asked & { membershipId: string; loseComputers?: string[] }

const record = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : null)
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

export function isPerson(v: unknown): v is Person {
  const p = record(v)
  return typeof p?.userId === 'string' && typeof p.name === 'string'
}

function asked(v: Record<string, unknown> | null): Asked | null {
  if (!v || !isPerson(v.by) || !isTime(v.since)) return null
  return { by: { userId: v.by.userId, name: v.by.name }, since: v.since, ...(typeof v.problem === 'string' ? { problem: v.problem } : {}) }
}

/** Field by field, since another Fleet Console may have written it; null for what is not one. */
export function parseLeaving(v: unknown): Leaving | null {
  const r = record(v)
  const its = asked(r)
  if (!r || !its || !isCount(r.projects) || !isCount(r.runs) || !isCount(r.computers)) return null
  const mayLose = (Array.isArray(r.mayLose) ? r.mayLose : []).flatMap((m: unknown) => {
    const c = record(m)
    return isComputerId(c?.id) && typeof c?.silent === 'boolean' ? [{ id: c.id, silent: c.silent }] : []
  })
  return {
    ...its, projects: r.projects, runs: r.runs, computers: r.computers,
    ...(isTime(r.answeredAt) ? { answeredAt: r.answeredAt } : {}), ...(mayLose.length ? { mayLose } : {}),
    ...(r.hqAway === true ? { hqAway: true } : {}), ...(r.neverJoined === true ? { neverJoined: true } : {}),
  }
}

export function parseStaying(v: unknown): Staying | null {
  const its = asked(record(v))
  return its && { ...its, ...(record(v)?.byItself === true ? { byItself: true } : {}) }
}

export const parseUnsaved = (v: unknown): UnsavedComputer[] => (Array.isArray(v) ? v : []).flatMap((c: unknown) => {
  const r = record(c)
  if (!r || !isComputerId(r.id) || typeof r.silent !== 'boolean' || typeof r.why !== 'string') return []
  return [{ id: r.id, silent: r.silent, why: r.why, project: typeof r.project === 'string' ? r.project : null, person: typeof r.person === 'string' ? r.person : null }]
})

export function parseLeftBehind(v: unknown): LeftBehind | null {
  const r = record(v)
  const its = asked(r)
  if (!r || !its || !isMembershipId(r.membershipId)) return null
  const lose = Array.isArray(r.loseComputers) ? r.loseComputers.filter(isComputerId) : []
  return { ...its, membershipId: r.membershipId, ...(lose.length ? { loseComputers: lose } : {}) }
}

/** The number of the last press, by which the site tells a later one from an earlier. */
export const isPressed = (v: unknown): v is number => isCount(v) && v > 0
