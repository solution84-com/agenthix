/**
 * The order of Now and the groups of Next (Home and Questions spec, H9 and H12). Pure, so the rules are tested on their own, and the
 * browser and hq's server read the same ones.
 */
import type { WorkRow } from './workTypes'

const DAY_MS = 86_400_000
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)

/** The Sunday of the week `today` is in, itself on a Sunday. */
export const sundayOf = (today: string): string => addDays(today, (7 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7)

/** A task with nothing happening for this long says so (H7). */
export const QUIET_DAYS = 3

/** Waiting for the reader, failed, running, waiting, the rest, then what was done today. */
export function nowRank(r: Pick<WorkRow, 'state' | 'doing' | 'waitsFor' | 'mine'>): number {
  if (r.state === 'DONE') return 5
  if (r.waitsFor?.you || (r.doing === 'needsYou' && r.mine)) return 0
  if (r.doing === 'failed') return 1
  if (r.doing === 'running') return 2
  if (r.doing !== null || r.waitsFor) return 3
  return 4
}

const byDue = (a: WorkRow, b: WorkRow) => (a.due ?? '9999').localeCompare(b.due ?? '9999')

/**
 * Now's rows in order, each In progress task beneath the topmost one here it is part of (H10). One stands where the
 * most pressing of it and what is beneath it would.
 */
export function inNowOrder(rows: readonly WorkRow[]): WorkRow[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  const topOf = (r: WorkRow): WorkRow => {
    const met = new Set([r.id])
    let top = r
    for (let up = r.parentId ? byId.get(r.parentId) : undefined; up && !met.has(up.id); up = up.parentId ? byId.get(up.parentId) : undefined) { met.add(up.id); top = up }
    return top
  }
  const beneath = new Map<string, WorkRow[]>()
  // A task in a circle written by hand has no top: it stands by itself.
  const placed = new Set<string>()
  for (const r of rows) {
    const top = topOf(r)
    if (top.id === r.id || r.state === 'DONE' || top.state === 'DONE' || topOf(top).id !== top.id) continue
    beneath.set(top.id, [...(beneath.get(top.id) ?? []), r])
    placed.add(r.id)
  }
  const sorted = (list: readonly WorkRow[]) => {
    const rank = new Map(list.map(r => [r.id, Math.min(nowRank(r), ...(beneath.get(r.id) ?? []).map(nowRank))]))
    return [...list].sort((a, b) => rank.get(a.id)! - rank.get(b.id)! || byDue(a, b) || a.key.localeCompare(b.key, 'en', { numeric: true }))
  }
  return sorted(rows.filter(r => !placed.has(r.id))).map(r => ({ ...r, beneath: sorted(beneath.get(r.id) ?? []) }))
}

export type NextGroup = 'today' | 'tomorrow' | 'week' | 'later' | 'none'

/** Late ones are Today's: they are due now. */
export function nextGroupOf(due: string | null, today: string): NextGroup {
  if (due === null) return 'none'
  if (due <= today) return 'today'
  if (due === addDays(today, 1)) return 'tomorrow'
  return due <= sundayOf(today) ? 'week' : 'later'
}
