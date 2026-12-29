/** What the organisation's numbers for Computers may be, for HQ's check and for the settings page's fields. */
export const COMPUTER_BOUNDS = { perProject: { least: 1, most: 20 }, idleMinutes: { least: 15, most: 7 * 24 * 60 } } as const

const within = (v: unknown, { least, most }: { least: number; most: number }) => typeof v === 'number' && Number.isInteger(v) && v >= least && v <= most

export const perProjectProblem = (v: unknown): string | null =>
  within(v, COMPUTER_BOUNDS.perProject) ? null : `A project may have from ${COMPUTER_BOUNDS.perProject.least} to ${COMPUTER_BOUNDS.perProject.most} Computers at once.`

export const idleMinutesProblem = (v: unknown): string | null =>
  within(v, COMPUTER_BOUNDS.idleMinutes) ? null : `A Computer is released after ${COMPUTER_BOUNDS.idleMinutes.least} minutes unused at the soonest, and a week (${COMPUTER_BOUNDS.idleMinutes.most}) at the latest.`
