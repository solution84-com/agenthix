/** Where the roadmap and a milestone are. What is chosen on a roadmap is in its address (roadmap.md RD1, RD5a), the same in every view. */
export const ROADMAP_HREF = '/roadmap'
/** A project's own Roadmap is a section of it (`?tool=roadmap`). */
export const ROADMAP_SECTION = 'roadmap'

export type RoadmapMode = 'cards' | 'flow' | 'timeline'
export type TimelineScale = 'week' | 'month' | 'quarter'
export type GroupBy = 'project' | 'date' | 'product'

/** A project is named by its key, as its own address names it; a key nobody sees is answered as one that isn't there. */
export const PROJECT_PARAM = 'project'
export const VIEW_PARAM = 'view'
const GROUP_PARAM = 'group'
export const FROM_PARAM = 'from'
/** What a timeline shows: how close, and the day at its left edge where that isn't today's place. */
const SCALE_PARAM = 'scale', DAY_PARAM = 'day'

/** Beside projects' keys, which are in capitals, what Milestones from may name: those out of sight, as one; Your space; and any other space by its key. */
export const FROM_UNSEEN = 'unseen'
export const FROM_YOURS = 'yours'
export const SPACE_PREFIX = 'space:'
export const spaceNamed = (from: string): string | undefined => (from.startsWith(SPACE_PREFIX) ? from.slice(SPACE_PREFIX.length) : undefined)

export const roadmapModeOf = (params: URLSearchParams): RoadmapMode => {
  const view = params.get(VIEW_PARAM)
  return view === 'flow' || view === 'timeline' ? view : 'cards'
}
export const scaleOf = (params: URLSearchParams): TimelineScale => {
  const scale = params.get(SCALE_PARAM)
  return scale === 'week' || scale === 'quarter' ? scale : 'month'
}
export const fromDayOf = (params: URLSearchParams): string | undefined => {
  const day = params.get(DAY_PARAM)
  return day && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) ? day : undefined
}
export const groupByOf = (params: URLSearchParams): GroupBy => {
  const group = params.get(GROUP_PARAM)
  return group === 'date' || group === 'product' ? group : 'project'
}

export const PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'] as const
export type Priority = (typeof PRIORITIES)[number]
/** Needs attention: At risk, and Blocked. */
export const ATTENTION = ['risk', 'blocked'] as const
export type Attention = (typeof ATTENTION)[number]
/** The most values one filter takes. */
export const CHOSEN_MAX = 100

/** Which tab of the operational page is open. */
export const TAB_PARAM = 'tab'

/** What a roadmap is narrowed to, as HQ's read names it. A filter with nothing chosen is left out. */
export interface ChosenFilters {
  from?: string[]
  /** Set where No milestone is left out. */
  noMilestone?: false
  /** Set where operational work is left out. */
  operational?: false
  statuses?: string[]
  agentIds?: string[]
  priorities?: Priority[]
  attention?: Attention[]
  /** Products by id: a card that names one of them or a product under one. */
  productIds?: string[]
}

const among = <T extends string>(all: readonly T[]) => (value: string): value is T => (all as readonly string[]).includes(value)

/** What isn't one HQ reads is left out, so an address typed by hand opens the roadmap. Each value is a parameter of its own: a status may have a comma in its name. */
export function filtersOf(params: URLSearchParams): ChosenFilters {
  const all = (name: string, reads: RegExp) => [...new Set(params.getAll(name))].filter(v => reads.test(v)).slice(0, CHOSEN_MAX)
  return inUse({
    from: all(FROM_PARAM, /^([A-Z]{2,6}|unseen|yours|space:[a-z0-9-]{1,32})$/), ...(params.get('nomilestone') === 'no' ? { noMilestone: false } : {}), ...(params.get('operational') === 'no' ? { operational: false } : {}),
    statuses: all('status', /^(BACKLOG|TODO|IN_PROGRESS|DONE):.{1,40}$/), agentIds: all('agent', /^[A-Za-z0-9_-]{1,64}$/),
    priorities: PRIORITIES.filter(p => params.getAll('priority').includes(p)), attention: all('needs', /./).filter(among(ATTENTION)),
    productIds: all('product', /^[A-Za-z0-9_-]{1,64}$/),
  })
}

/** Without the filters that have nothing chosen. */
const inUse = (f: ChosenFilters): ChosenFilters =>
  Object.fromEntries(Object.entries(f).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v === false))) as ChosenFilters

const put = (params: URLSearchParams, name: string, value: string | undefined) => { if (value === undefined) params.delete(name); else params.set(name, value) }

/** The address with these filters in place of those it has. */
export function withFilters(params: URLSearchParams, f: ChosenFilters): URLSearchParams {
  const next = new URLSearchParams(params)
  const putAll = (name: string, values: readonly string[] = []) => { next.delete(name); for (const v of values) next.append(name, v) }
  putAll(FROM_PARAM, f.from)
  put(next, 'nomilestone', f.noMilestone === false ? 'no' : undefined)
  put(next, 'operational', f.operational === false ? 'no' : undefined)
  putAll('status', f.statuses)
  putAll('agent', f.agentIds)
  putAll('priority', f.priorities)
  putAll('needs', f.attention)
  putAll('product', f.productIds)
  return next
}

/** The filters as the address would give them back: what is empty left out, and everything in its order. */
export const asHeld = (f: ChosenFilters): ChosenFilters => filtersOf(withFilters(new URLSearchParams(), f))

export function withView(params: URLSearchParams, { mode, groupBy }: { mode?: RoadmapMode; groupBy?: GroupBy }): URLSearchParams {
  const next = new URLSearchParams(params)
  if (mode) put(next, VIEW_PARAM, mode === 'cards' ? undefined : mode)
  if (groupBy) put(next, GROUP_PARAM, groupBy === 'project' ? undefined : groupBy)
  return next
}

/** Another scale opens at today again, as the chart does. */
export function withDates(params: URLSearchParams, { scale, day }: { scale?: TimelineScale; day?: string }): URLSearchParams {
  const next = new URLSearchParams(params)
  if (scale) put(next, SCALE_PARAM, scale === 'month' ? undefined : scale)
  put(next, DAY_PARAM, day)
  return next
}

/** Every project's roadmap, or one project's, still in the Roadmap place. */
export function roadmapHref({ projectKey, mode = 'cards' }: { projectKey?: string; mode?: RoadmapMode } = {}): string {
  const params = new URLSearchParams()
  if (projectKey) params.set(PROJECT_PARAM, projectKey)
  if (mode !== 'cards') params.set(VIEW_PARAM, mode)
  const query = params.toString()
  return query ? `${ROADMAP_HREF}?${query}` : ROADMAP_HREF
}

/**
 * Where a project's own Timeline was: its roadmap's third view, or the task that was open in it. Null for any other address.
 */
export function oldTimelineAddress(search: string): string | null {
  const params = new URLSearchParams(search)
  if (params.get('tool') !== 'timeline') return null
  const task = params.get('ttask')
  if (task) return `/tasks/${encodeURIComponent(task)}${params.get('tview') === 'session' ? '/session' : ''}`
  return `?tool=${ROADMAP_SECTION}&${VIEW_PARAM}=timeline`
}

/** A milestone has one page, opened by its key as a task's is (RD10; `components/links.ts`). */
export const MILESTONES_PATH = '/milestones'
