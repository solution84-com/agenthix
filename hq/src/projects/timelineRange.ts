/** The work a timeline shows (adr-0098): how far back it is asked for, and runs as slices of it. Pure. */
import type { RunRow } from '@agenthix/core'

const DAY_MS = 24 * 60 * 60 * 1000
/** A year and a bit: as far back as a chart goes. */
const MAX_RANGE_DAYS = 400

export type Range = { from: Date; to: Date }

const dayStart = (d: Date): number => d.getTime() - (((d.getTime() % DAY_MS) + DAY_MS) % DAY_MS)

/** The work a roadmap shows: what was done in that time, up to the end of today wherever the reader is. */
export function workRange(now: Date): Range {
  const to = dayStart(now) + 2 * DAY_MS
  return { from: new Date(to - MAX_RANGE_DAYS * DAY_MS), to: new Date(to) }
}

/** As far back and on as a chart draws on the widest screen: it stops at a year back and three on, or a screen from today where that is more. */
const START_BACK_DAYS = 800
const START_ON_DAYS = 2600

/** The start times a roadmap shows: any further off is on no chart. */
export function startRange(now: Date): Range {
  const today = dayStart(now)
  return { from: new Date(today - START_BACK_DAYS * DAY_MS), to: new Date(today + START_ON_DAYS * DAY_MS) }
}

export type RunSlice = { runId: string; taskId: string; status: RunRow['status']; start: string; end: string | null }

/**
 * The slices of work inside the range: each run of one of `taskIds`, from when
 * it started (or was made, if it never started) to when it ended — still open
 * while it runs.
 */
export function runSlices(runs: RunRow[], taskIds: Set<string>, r: Range, now: Date): RunSlice[] {
  return runs.flatMap(run => {
    if (!run.taskId || !taskIds.has(run.taskId)) return []
    const start = new Date(run.startedAt ?? run.createdAt)
    const end = run.endedAt ? new Date(run.endedAt) : run.status === 'RUNNING' || run.status === 'PENDING' ? now : start
    if (start >= r.to || end < r.from) return []
    return [{ runId: run.id, taskId: run.taskId, status: run.status, start: start.toISOString(), end: run.endedAt }]
  })
}

/** The `run.listPage` cursor that starts the page at the range's end: one read reaches back from there. */
export function pageCursorAt(to: Date): string {
  return `${to.toISOString()}|0`
}
