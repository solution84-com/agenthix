/** What each Show choice puts on the timeline, as an ordered list of rows (spec §3). Pure. */
import { ms } from './layout'
import type {
  TimelineLaneData, TimelineData, TimelineParentData, TimelineMilestoneData, TimelineShow, TimelineSprintData, TimelineTaskData,
} from './types'

/** How deep a row stands under the parents drawn above it; 0 in a lane itself. */
type Placed = { depth: number; /** It says its type: the lane it stands in is another's, or there is none. */ typed: boolean }

export type TimelineRow =
  | { kind: 'sprints'; sprints: TimelineSprintData[] }
  | { kind: 'lane'; lane: TimelineLaneData; folded: boolean }
  /** `open`: whether its subtasks are drawn under it; null where it has none to draw. */
  | ({ kind: 'parent'; parent: TimelineParentData; open: boolean | null } & Placed)
  | ({ kind: 'task'; task: TimelineTaskData } & Placed)
  | { kind: 'milestone'; milestone: TimelineMilestoneData }
  | { kind: 'heading'; id: string; label: string }
  | { kind: 'empty'; id: string; label: string }

export interface RowOptions {
  show: TimelineShow
  /** Lanes the person chose not to show (Types ▾): tasks of those types are not drawn at all. */
  hiddenLaneIds: ReadonlySet<string>
  /** Lanes folded away. */
  foldedLaneIds: ReadonlySet<string>
  /** Parents the person opened or closed: each is otherwise open on Tasks, and closed on Parents. */
  toggledParentIds?: ReadonlySet<string>
  /** Off where there is one lane, which its header would only repeat. */
  laneHeaders?: boolean
}

const when = (t: TimelineTaskData): number => {
  const at = t.planStart ?? t.planFinish ?? t.startAt
  return at ? ms(at) : Number.MAX_SAFE_INTEGER
}
const parentWhen = (e: TimelineParentData): number => (e.span ? ms(e.span.start) : when(e))
const byWhen = <T,>(key: (x: T) => number) => (a: T, b: T) => key(a) - key(b)

type Item = { at: number } & ({ parent: TimelineParentData } | { task: TimelineTaskData })
const taskOf = (i: Item): TimelineTaskData => ('parent' in i ? i.parent : i.task)

/**
 * Every lane's rows. Each task is drawn once: under its parent where that is drawn and open, whatever lane it is in, and
 * otherwise in its own type's lane. A closed parent hides its subtasks, but one that has subtasks itself then stands in
 * its own lane, so each lane always has its type's parents.
 */
function laneRows(data: TimelineData, { show, hiddenLaneIds, toggledParentIds }: RowOptions): (lane: TimelineLaneData) => TimelineRow[] {
  const items: Item[] = [...data.parents.map(parent => ({ parent, at: parentWhen(parent) })), ...data.tasks.map(task => ({ task, at: when(task) }))]
    .filter(i => !hiddenLaneIds.has(taskOf(i).laneId ?? ''))
  const parents = new Map(items.flatMap(i => ('parent' in i ? [[i.parent.id, i.parent] as const] : [])))
  const above = (i: Item) => parents.get(taskOf(i).parent?.id ?? '')
  const isOpen = (p: TimelineParentData) => (show === 'tasks') !== !!toggledParentIds?.has(p.id)
  const under = new Map<string, Item[]>()
  for (const i of items) {
    const p = above(i)
    if (p) under.set(p.id, [...(under.get(p.id) ?? []), i])
  }

  return (lane) => {
    const rows: TimelineRow[] = []
    const draw = (i: Item, depth: number) => {
      const typed = taskOf(i).laneId !== lane.id
      if (!('parent' in i)) { rows.push({ kind: 'task', task: i.task, depth, typed }); return }
      const beneath = [...(under.get(i.parent.id) ?? [])].sort(byWhen(x => x.at))
      const open = beneath.length > 0 ? isOpen(i.parent) : null
      rows.push({ kind: 'parent', parent: i.parent, depth, typed, open })
      if (open) for (const b of beneath) draw(b, depth + 1)
    }
    const mine = items.filter(i => taskOf(i).laneId === lane.id)
    const own = mine.filter((i) => {
      const p = above(i)
      return p ? 'parent' in i && !isOpen(p) : 'parent' in i || show === 'tasks'
    }).sort(byWhen(i => i.at))
    for (const i of own.filter(i => 'parent' in i)) draw(i, 0)
    for (const i of own.filter(i => !('parent' in i))) draw(i, 0)
    if (rows.length === 0) rows.push({ kind: 'empty', id: lane.id, label: emptyWords(mine, show) })
    return rows
  }
}

/** Why a lane has no rows: what is in the range stands under its parents, or has no subtasks, or there is nothing. */
function emptyWords(mine: readonly Item[], show: TimelineShow): string {
  if (mine.length === 0) return 'Nothing here in this range.'
  return show === 'tasks' || mine.some(i => 'parent' in i) ? 'All under their parents.' : 'None here has subtasks.'
}

function milestoneRows(data: TimelineData, hidden: ReadonlySet<string>): TimelineRow[] {
  const rows: TimelineRow[] = []
  const parentById = new Map(data.parents.filter(e => !e.laneId || !hidden.has(e.laneId)).map(e => [e.id, e]))
  const taskById = new Map(data.tasks.filter(t => !t.laneId || !hidden.has(t.laneId)).map(t => [t.id, t]))
  const placed = new Set<string>()
  for (const milestone of [...data.milestones].sort(byWhen(m => ms(m.date)))) {
    rows.push({ kind: 'milestone', milestone })
    for (const id of milestone.taskIds) {
      const parent = parentById.get(id)
      const task = taskById.get(id)
      if (parent) rows.push({ kind: 'parent', parent, depth: 1, typed: true, open: null })
      else if (task) rows.push({ kind: 'task', task, depth: 1, typed: true })
      placed.add(id)
    }
  }
  const rest = [...parentById.values()].filter(e => !placed.has(e.id)).sort(byWhen(parentWhen))
  if (rest.length > 0) {
    rows.push({ kind: 'heading', id: 'no-milestone', label: 'Not under a milestone in view' })
    for (const parent of rest) rows.push({ kind: 'parent', parent, depth: 0, typed: true, open: null })
  }
  if (rows.length === 0) rows.push({ kind: 'empty', id: 'milestones', label: 'No milestones, and nothing with subtasks, in this range.' })
  return rows
}

export function buildRows(data: TimelineData, options: RowOptions): TimelineRow[] {
  const { show, hiddenLaneIds, foldedLaneIds, laneHeaders = true } = options
  if (show === 'milestones') return milestoneRows(data, hiddenLaneIds)
  const rowsOf = laneRows(data, options)
  const lanes = data.lanes.filter(l => !hiddenLaneIds.has(l.id)).flatMap<TimelineRow>((lane) => {
    if (!laneHeaders) return rowsOf(lane)
    const folded = foldedLaneIds.has(lane.id)
    return [{ kind: 'lane', lane, folded }, ...(folded ? [] : rowsOf(lane))]
  })
  return [
    ...(data.sprints.length > 0 ? [{ kind: 'sprints', sprints: data.sprints } as const] : []),
    ...(lanes.length > 0 ? lanes : [{ kind: 'empty', id: 'lanes', label: data.lanes.length > 0 ? 'Every type is hidden: choose them in Types.' : 'Nothing is planned yet.' } as const]),
  ]
}

/** One row from another, whatever is opened above it: a row keeps its focus as others come and go. */
export function rowKey(row: TimelineRow): string {
  switch (row.kind) {
    case 'sprints': return 'sprints'
    case 'lane': return `lane:${row.lane.id}`
    case 'parent': return `parent:${row.parent.id}`
    case 'task': return `task:${row.task.id}`
    case 'milestone': return `milestone:${row.milestone.id}`
    default: return `${row.kind}:${row.id}`
  }
}

/** The task a row stands for, if any, so a run's slices can be found for it. */
export const slicesFor = (data: TimelineData, taskId: string) => data.runs.slices.filter(s => s.taskId === taskId)
