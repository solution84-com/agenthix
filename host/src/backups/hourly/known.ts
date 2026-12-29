/**
 * What is known of a project's hourly backups, whichever machine it was on when each was taken. All that chooses one asks
 * `backupsOf`, and nothing is cleared but what `staying` leaves out.
 */
import type { FailingBackup, HomesList } from '@agenthix/core'
import { settledHomes } from '../sameHomes'
import type { Backup, HourlyRecord, Kept } from './record'
import { HOURLY } from './repository'

const DAY_MS = 24 * 60 * 60_000

/** The newest last. One from before a restore comes before any taken since. */
const inOrder = (all: readonly Backup[]): Backup[] => [...all].sort((a, b) => Number(!a.before) - Number(!b.before) || a.at.localeCompare(b.at))

export const newestOf = (its: Kept | undefined, which: (b: Backup) => boolean = () => true): Backup | null => inOrder(its?.backups ?? []).filter(which).at(-1) ?? null

/** `use`: the newest that can be read. `away`: a newer one, or the only one, kept on a machine that doesn't answer. */
export function backupsOf(r: HourlyRecord, id: string, answers: (machine: string) => boolean): { use: Backup | null; away: Backup | null } {
  const its = r.projects[id]
  const [use, newest] = [newestOf(its, b => answers(b.keptOn)), newestOf(its)]
  return { use, away: newest === use ? null : newest }
}

export type Facts = {
  /** Every project there is; null when that can't be told. */
  projects: ReadonlySet<string> | null
  /** Those that are moving, or have something left where they were. */
  moving: ReadonlySet<string>
  now: Date
  answers: (machine: string) => boolean
}

/** The last of each of the newest `many` hours or days that have one. */
const lastOfEach = (all: readonly Backup[], length: number, many: number): Backup[] =>
  [...new Map(all.map(b => [b.at.slice(0, length), b])).values()].slice(-many)

/**
 * Those that are not cleared: the newest, also of those that can be read, the newest on each machine that keeps any, since
 * that machine may be the last one left, and an hour's and a day's for as long as those are kept. Of a project that is gone,
 * all that are not past that time. While a project moves, and until nothing is left where it was, all of them.
 */
export function staying(its: Kept, { exists, moving, used, now, answers }: Pick<Facts, 'now' | 'answers'> & { exists: boolean; moving: boolean; used: ReadonlySet<string> }): Backup[] {
  if (moving) return its.backups
  const since = inOrder(its.backups).filter(b => !b.before)
  const recent = since.filter(b => now.getTime() - Date.parse(b.at) < HOURLY.daysKept * DAY_MS)
  const stay = new Set([
    ...its.backups.filter(b => b.before || used.has(b.snapshot)),
    ...(exists ? [
      newestOf(its), newestOf(its, b => answers(b.keptOn)), ...lastOfEach(since, 13, HOURLY.hoursKept), ...lastOfEach(since, 10, HOURLY.daysKept),
      ...new Map(recent.map(b => [b.keptOn, b])).values(),
    ] : recent),
  ])
  return its.backups.filter(b => stay.has(b))
}

/** The record without what needn't stay. What a machine keeps that doesn't answer is left as it is. */
export function thinned(r: HourlyRecord, f: Facts): void {
  const only = (its: Kept, exists: boolean, moving: boolean, used: ReadonlySet<string>) => {
    const stay = new Set(staying(its, { exists, moving, used, now: f.now, answers: f.answers }))
    its.backups = its.backups.filter(b => stay.has(b) || !f.answers(b.keptOn))
  }
  only(r.site, true, false, new Set())
  const used = new Set(r.site.backups.flatMap(b => b.with ?? []))
  for (const [id, its] of Object.entries(r.projects)) {
    const exists = !f.projects || f.projects.has(id)
    only(its, exists, f.moving.has(id), used)
    if (!exists && !its.backups.length) delete r.projects[id]
  }
}

/** Whether `machine` is a project's home; null when that isn't known. The first machine's own are in no list. */
export function atHome(homes: HomesList | null, first: string, machine: string, id: string): boolean | null {
  if (!homes) return null
  const at = Object.entries(settledHomes(homes)).filter(([, ids]) => ids.includes(id)).map(([m]) => m)
  if (at.length === 1) return at[0] === machine
  return at.length ? null : machine === first
}

/** The projects whose last two tries or more failed. `there`: those there are; null when that can't be told. */
export function failedTwice(r: HourlyRecord, there: ReadonlySet<string> | null): FailingBackup[] {
  return Object.entries(r.projects).flatMap(([project, its]) => (its.failed && its.failed.times > 1 && (!there || there.has(project))
    ? [{ project, why: its.failed.why, ...(its.failed.file ? { file: its.failed.file } : {}), since: its.failed.since, lastGoodAt: newestOf(its)?.at ?? null }] : []))
}

/** Why the last backup of something on this machine failed, without what a project or its files are called: it is told outside the Site. */
export function hourlyProblem(r: HourlyRecord, machine: string): string | null {
  if (r.site.failed?.machine === machine) return r.site.failed.file ? "one of its files can't be read" : r.site.failed.why
  const its = Object.values(r.projects).flatMap(k => (k.failed?.machine === machine ? [k.failed] : []))
  if (!its.length) return null
  const why = new Set(its.map(f => (f.file ? "one of its files can't be read" : f.why)))
  return `${its.length === 1 ? 'a project' : `${its.length} projects`} could not be backed up${why.size === 1 ? `: ${[...why][0]}` : ''}`
}
