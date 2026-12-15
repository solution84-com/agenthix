import { createContext, useContext } from 'react'
import type { PlanChange, TimelineSlice } from '@agenthix/ui/timeline'
import type { PlanCard } from '../../planCards'

/** What every row of one roadmap's timeline is drawn with, however deep it stands. */
export interface TimelineHow {
  /** The one project looked at. */
  only?: string
  /** Milestones from, as it is chosen: it says whose tasks are under No milestone. */
  from?: string[]
  /** The projects whose changes are told as they happen. */
  live: readonly (string | undefined)[]
  /** What was just made here, by id. */
  fresh: readonly string[]
  onMade: (id: string) => void
  open: (task: PlanCard) => void
  changePlan: (task: PlanCard, change: PlanChange) => void
  /** When a task of the one project is set to start, and the work its agents did, for who sees the work. */
  startOf: (taskId: string) => Date | undefined
  workOf: (taskId: string) => readonly TimelineSlice[] | undefined
  /** Absent: the person doesn't change when work starts. */
  changeStart?: (task: PlanCard, at: Date) => void
}

export const TimelineHowContext = createContext<TimelineHow | null>(null)

export function useTimelineHow(): TimelineHow {
  const how = useContext(TimelineHowContext)
  if (!how) throw new Error("A row of the roadmap's timeline is drawn inside RoadmapTimeline")
  return how
}
