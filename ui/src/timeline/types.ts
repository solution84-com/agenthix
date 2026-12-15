/** What the timeline screens draw. The shape is the timeline query's, with dates as dates or their ISO strings. */

export type Instant = Date | string

export interface TimelineAgent { id: string; name: string; handle: string }

export interface TimelineTaskData {
  id: string
  key: string
  title: string
  type?: { name: string; kind: string } | null
  /** Its own type's lane. Under its parent it is drawn in its parent's. */
  laneId: string | null
  state: string
  runState: string | null
  needsYou: boolean
  assignedAgent: TimelineAgent | null
  /** Its parent; the id only where the reader can open it. */
  parent?: { id?: string } | null
  milestoneId?: string | null
  planStart: Instant | null
  planFinish: Instant | null
  /** ▶ the task's own start time. */
  startAt: Instant | null
}

export interface TimelineParentData extends TimelineTaskData {
  span: { start: Instant; finish: Instant; fromTasks: boolean } | null
  taskIds: string[]
}

export interface TimelineSprintData {
  id: string
  number: number
  label: string
  startDate: Instant
  finishDate: Instant
  finishedAt: Instant | null
}

/** A lane: one of the project's task types. */
export interface TimelineLaneData {
  id: string
  name: string
  kind: string
  backlogCount: number
}

export interface TimelineMilestoneData { id: string; name: string; date: Instant; taskIds: string[] }

export interface TimelineSlice { runId: string; taskId: string; status: string; start: string; end: string | null }

export interface TimelineData {
  /** The range the timeline was read for: all that is known, or a window around today when it is more than a range may be. */
  from?: Instant
  to?: Instant
  capped?: boolean
  lanes: TimelineLaneData[]
  /** The project's series, over every lane. */
  sprints: TimelineSprintData[]
  tasks: TimelineTaskData[]
  parents: TimelineParentData[]
  milestones: TimelineMilestoneData[]
  runs: { slices: TimelineSlice[]; unavailable: string | null; truncated: boolean }
}

export type TimelineScale = 'week' | 'month' | 'quarter'
/** What is drawn: tasks under their parent, parents alone until one is opened, or milestones with their parents under them. */
export type TimelineShow = 'tasks' | 'parents' | 'milestones'

export const SCALE_LABEL: Record<TimelineScale, string> = { week: 'Week', month: 'Month', quarter: 'Quarter' }
export const SHOW_LABEL: Record<TimelineShow, string> = { tasks: 'Tasks', parents: 'Parents', milestones: 'Milestones' }

/** Each scale opens on what suits it (spec §3): Week on tasks, Month on parents, Quarter on milestones. */
export const DEFAULT_SHOW: Record<TimelineScale, TimelineShow> = { week: 'tasks', month: 'parents', quarter: 'milestones' }

/** A plan change a drag makes: whole days, `YYYY-MM-DD`. */
export interface PlanChange { planStart: string; planFinish: string }
