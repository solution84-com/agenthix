/**
 * A project's dates as the screens show and send them (spaces spec S17). A start or finish is a calendar day: hq
 * stores it at UTC midnight and sends it as a `Date`, so it is read in UTC, never through the browser's time zone,
 * or a person west of UTC would see the day before. It is sent back as `YYYY-MM-DD`.
 */

type Day = Date | string | null | undefined

const asDate = (d: Day): Date | null => {
  if (!d) return null
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? null : date
}

/** The day as a date field holds it, `YYYY-MM-DD`, or '' for none. */
export function dayValue(d: Day): string {
  const date = asDate(d)
  return date ? date.toISOString().slice(0, 10) : ''
}

/** "1 Feb 2027". */
export function dayWords(d: Day): string {
  const date = asDate(d)
  return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''
}

/** A project's dates in one phrase: "Ongoing", "From 1 Feb 2027", "Until 31 May 2027", "1 Feb 2027 – 31 May 2027". */
export function datesLine(startsOn: Day, finishesOn: Day): string {
  const start = dayWords(startsOn)
  const finish = dayWords(finishesOn)
  if (start && finish) return `${start} – ${finish}`
  if (start) return `From ${start}`
  if (finish) return `Until ${finish}`
  return 'Ongoing'
}

/**
 * Where a project's dates are shown: "Closed 30 Nov 2026" once it is closed, whatever its dates said, else its dates
 * (S4 of the design review: a closed project is never "Ongoing").
 */
export function whenLine(p: { startsOn?: Day; finishesOn?: Day; closedAt?: Day }): string {
  return p.closedAt ? `Closed ${momentDay(p.closedAt)}` : datesLine(p.startsOn, p.finishesOn)
}

/** What is wrong with two typed days, as the field under the finish says it; null when nothing is. */
export function datesProblem(start: string, finish: string): string | null {
  if (start && finish && finish < start) return `The finish is before the start: a project finishes on or after ${dayWords(start)}.`
  return null
}

/** A moment (when it was closed) as the person's own calendar has it: "30 Nov 2026". */
export function momentDay(at: Day): string {
  const date = asDate(at)
  return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
}

/** The closed banner's words (screens N21). */
export function closedLine(at: Day, byName: string | null | undefined): string {
  return `Closed on ${momentDay(at)}${byName ? ` by ${byName}` : ''}. Everything is kept and read-only.`
}
