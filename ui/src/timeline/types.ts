/** What a timeline draws: days as dates or their ISO strings, and one task as its row has it. */

export type Instant = Date | string

/** Whole days, both of them in it. */
export interface DaySpan { from: Instant; to: Instant }

export interface TimelineTaskData {
  id: string
  title: string
  state: string
  start: Instant | null
  due: Instant | null
  /** The first and the last day of what is beneath it; null where nothing there has a date. */
  beneath: DaySpan | null
}

export interface TimelineSprintData {
  id: string
  label: string
  startDate: Instant
  finishDate: Instant
  finishedAt: Instant | null
}

/** One run of a task's agent; still going where it has no end. */
export interface TimelineSlice { runId: string; taskId: string; status: string; start: string; end: string | null }

export type TimelineScale = 'week' | 'month' | 'quarter'
export const SCALE_LABEL: Record<TimelineScale, string> = { week: 'Week', month: 'Month', quarter: 'Quarter' }

/** A plan change a drag makes, in whole days, `YYYY-MM-DD`: a date the task doesn't have is left as it is. */
export interface PlanChange { planStart?: string; planFinish?: string }
