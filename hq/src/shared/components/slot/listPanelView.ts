/**
 * The places' list panels' pure part (places.md §4, L11–L13): Recent's date groups in the browser's timezone, the
 * order a panel keeps while it is open, and whether a row is the page open now. Everything listed comes from the server's answer for the viewer (R3); nothing here is kept.
 */
import type { ListPlaceItem } from '@agenthix/core'

export const DATE_GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Earlier'] as const
export type DateGroup = (typeof DATE_GROUPS)[number]

const DAY_MS = 24 * 60 * 60 * 1000

/** Whole calendar days between two moments, in the browser's timezone (a day of 23 or 25 hours counts as one). */
function daysBetween(then: Date, now: Date): number {
  const start = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((start(now) - start(then)) / DAY_MS)
}

/**
 * The date group of an open: today and yesterday by the browser's calendar, then the seven days before yesterday,
 * then Earlier. A moment ahead of the browser's clock is Today; one never opened (or unreadable) is Earlier.
 */
export function dateGroupOf(openedAt: string | null, now: Date): DateGroup {
  if (!openedAt) return 'Earlier'
  const then = new Date(openedAt)
  if (Number.isNaN(then.getTime())) return 'Earlier'
  const days = daysBetween(then, now)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days <= 7) return 'Previous 7 days'
  return 'Earlier'
}

/** Recent under its date headings, in the order given; a group with nothing in it is not shown. */
export function byDate<T extends { openedAt: string | null }>(items: T[], now: Date): { heading: DateGroup; items: T[] }[] {
  const groups = new Map<DateGroup, T[]>()
  for (const item of items) {
    const g = dateGroupOf(item.openedAt, now)
    groups.set(g, [...(groups.get(g) ?? []), item])
  }
  return DATE_GROUPS.flatMap((heading) => (groups.has(heading) ? [{ heading, items: groups.get(heading)! }] : []))
}

const newestFirst = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '')

/**
 * Recent as a panel open now draws it (L13): what it drew keeps its place and its date, so opening a row never moves
 * the row under the pointer. Only membership follows the server: a row the fresh answer lacks (access lost, deleted,
 * pinned) is gone at once (R3); a row it adds (unpinned, opened elsewhere) goes in by its date. Names and addresses are
 * always the fresh ones. `drawn` is null before the panel has drawn anything: the fresh order is then taken as it is.
 */
export function holdOrder(drawn: ListPlaceItem[] | null, fresh: ListPlaceItem[]): ListPlaceItem[] {
  if (!drawn) return fresh
  const now = new Map(fresh.map((i) => [i.id, i]))
  const kept = drawn.flatMap((d) => {
    const f = now.get(d.id)
    return f ? [{ ...f, openedAt: d.openedAt }] : []
  })
  const had = new Set(kept.map((k) => k.id))
  const out = [...kept]
  for (const item of fresh) {
    if (had.has(item.id)) continue
    const at = out.findIndex((o) => newestFirst(o.openedAt, item.openedAt) > 0)
    out.splice(at === -1 ? out.length : at, 0, item)
  }
  return out
}

/**
 * Whether a row's address is the page open now: the same path, and every parameter the row names set the same. `exact`
 * also wants no other parameter the row could name (All among Your tasks' filters is `/tasks`, not `/tasks?view=done`).
 */
export function isCurrent(href: string, pathname: string, search: string, exact = false): boolean {
  const to = new URL(href, 'http://x')
  if (to.pathname !== pathname) return false
  const here = new URLSearchParams(search)
  for (const [name, value] of to.searchParams) if (here.get(name) !== value) return false
  if (exact) for (const name of here.keys()) if (!to.searchParams.has(name)) return false
  return true
}
