/**
 * The words of a project's Overview (roadmap.md RD13 to RD17): days, how long since, and how far off a milestone is.
 * Pure, so the wording is tested on its own.
 */
const DAY = 86_400_000
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The reader's own day, `YYYY-MM-DD`: a due date is a day, not a moment. */
export function localDay(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** "14 Mar", with the year only where it isn't this one's or the next twelve months'. */
export function dayWords(day: string, today: string): string {
  const far = Math.abs(Date.parse(day) - Date.parse(today)) > 365 * DAY
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(far ? { year: 'numeric' } : {}) })
}

/** "in 13 weeks", "in a year", "today", "3 days ago". */
export function awayWords(day: string, today: string): string {
  const days = Math.round((Date.parse(day) - Date.parse(today)) / DAY)
  const n = Math.abs(days)
  if (days === 0) return 'today'
  const years = Math.round(n / 365)
  const far = n < 14 ? some(n, 'day') : n < 364 ? some(Math.round(n / 7), 'week') : years === 1 ? 'a year' : some(years, 'year')
  return days > 0 ? `in ${far}` : `${far} ago`
}

/** "just now", "20 minutes ago", "3 hours ago", "5 days ago". */
export function sinceWords(at: string | Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${some(minutes, 'minute')} ago`
  const hours = Math.floor(minutes / 60)
  return `${hours < 48 ? some(hours, 'hour') : some(Math.floor(hours / 24), 'day')} ago`
}

export function whenMilestone(date: string | null, today: string): string {
  return date ? `${dayWords(date, today)} · ${awayWords(date, today)}` : 'No date'
}

/** Where a task opens, from a place's own address. */
export const taskIn = (home: string, key: string, waiting = false) => `${home}?tool=tasks&task=${encodeURIComponent(key)}${waiting ? '&at=waiting' : ''}`

/** A card may be another project's (At risk): its key says which. */
export function taskHref(home: string, ownKey: string, key: string, waiting = false): string {
  const project = key.slice(0, key.lastIndexOf('-'))
  return taskIn(project === ownKey ? home : `/projects/${project}`, key, waiting)
}
