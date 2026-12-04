/**
 * A project's optional dates (spaces spec S17): a start, a finish, both or neither (ongoing). They start and stop
 * nothing. A day is sent as `YYYY-MM-DD` and stored as that calendar day (`@db.Date`), never through a time zone, so
 * it reads the same day everywhere; null clears it. A finish before the start is refused with the reason, checked
 * against the stored other date when only one is sent.
 */
import { HttpError, prisma } from 'wasp/server'
import { NOTHING_CHANGED } from './membership'

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

export type ProjectDatesArgs = { startsOn?: string | null; finishesOn?: string | null }
export type ProjectDates = { startsOn?: Date | null; finishesOn?: Date | null }

/** The day as stored, or null to clear it; undefined when it was not sent. */
export function checkedDay(value: unknown, which: string): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const m = typeof value === 'string' ? DAY.exec(value) : null
  const day = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null
  if (!m || !day || day.getUTCFullYear() !== Number(m[1]) || day.getUTCMonth() !== Number(m[2]) - 1 || day.getUTCDate() !== Number(m[3])) {
    throw new HttpError(400, `The ${which} must be a day, as YYYY-MM-DD. ${NOTHING_CHANGED}`)
  }
  return day
}

const shown = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function requireInOrder(start: Date | null, finish: Date | null) {
  if (start && finish && finish.getTime() < start.getTime()) {
    throw new HttpError(400, `The finish, ${shown(finish)}, is before the start, ${shown(start)}: a project finishes on or after it starts. ${NOTHING_CHANGED}`)
  }
}

/** A new project's dates, checked; empty when neither was sent. */
export function checkedNewProjectDates(args: ProjectDatesArgs): ProjectDates {
  const startsOn = checkedDay(args.startsOn, 'start')
  const finishesOn = checkedDay(args.finishesOn, 'finish')
  requireInOrder(startsOn ?? null, finishesOn ?? null)
  return {
    ...(startsOn ? { startsOn } : {}),
    ...(finishesOn ? { finishesOn } : {}),
  }
}

/** The dates to write, checked; empty when neither was sent. */
export async function checkedProjectDates(projectId: string, args: ProjectDatesArgs): Promise<ProjectDates> {
  const startsOn = checkedDay(args.startsOn, 'start')
  const finishesOn = checkedDay(args.finishesOn, 'finish')
  if (startsOn === undefined && finishesOn === undefined) return {}
  const stored = await prisma.project.findUnique({ where: { id: projectId }, select: { startsOn: true, finishesOn: true } })
  const start = startsOn === undefined ? stored?.startsOn ?? null : startsOn
  const finish = finishesOn === undefined ? stored?.finishesOn ?? null : finishesOn
  requireInOrder(start, finish)
  return {
    ...(startsOn !== undefined ? { startsOn } : {}),
    ...(finishesOn !== undefined ? { finishesOn } : {}),
  }
}
