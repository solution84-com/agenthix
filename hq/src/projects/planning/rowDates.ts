/**
 * When things are, for the roadmap over dates (roadmap.md RD19c): a task's own days, and the days of what is beneath it. A
 * lighter bar is drawn from the second, so they come from the tasks the reader sees and no other: nothing here moves when
 * one out of their sight does (access.md A14). Pure, over a plan already read.
 */
import { beneath, isPlanned, type Plan, type PlanTask, type Sees } from './progress'

/** Whole days, as `YYYY-MM-DD`, both of them in it. */
export type Days = { from: string; to: string }
/** `start`: beside a card's own due date. `beneath`: the first and the last day of everything the reader sees under it; null where none has a date. */
export type RowDates = { start: string | null; beneath: Days | null }

type Figures = { /** In milliseconds. */ from: number; to: number; unseen: number }
const NOTHING: Figures = { from: Infinity, to: -Infinity, unseen: 0 }
const joined = (a: Figures, b: Figures): Figures => ({ from: Math.min(a.from, b.from), to: Math.max(a.to, b.to), unseen: a.unseen + b.unseen })

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)
const daysOf = ({ from, to }: Figures): Days | null => (from > to ? null : { from: dayOf(from), to: dayOf(to) })

export interface Dated {
  dates: (t: PlanTask) => RowDates
  /** A task's own days and those beneath it, of any of these: what a chart of them covers. */
  cover: (tasks: readonly PlanTask[]) => Days | null
  /** How many beneath it are out of the reader's sight. */
  unseen: (id: string) => number
  /** By first day, a task's own before its subtasks'; those with none last, and otherwise as their projects have them. */
  byDate: (a: PlanTask, b: PlanTask) => number
}

/** Each task's figures are worked out once from those right beneath it, so a plan costs what it is large and not how it is nested. */
export function datedIn(plan: Plan, sees: Sees): Dated {
  const known = new Map<string, Figures>()
  const own = (t: PlanTask): Figures => {
    if (!isPlanned(t)) return NOTHING
    if (!sees.has(t.projectId)) return { ...NOTHING, unseen: 1 }
    const days = [t.start, t.due].flatMap(d => (d ? [d.getTime()] : []))
    return { from: Math.min(...days), to: Math.max(...days), unseen: 0 }
  }
  const under = (id: string): Figures => {
    const found = known.get(id)
    if (found) return found
    const top = plan.tasks.get(id)
    // The deepest first, so each finds those beneath it done; a circle written by hand is cut where it is met again.
    for (const t of [...beneath(plan, id).reverse(), ...(top ? [top] : [])]) {
      if (known.has(t.id)) continue
      known.set(t.id, (plan.children.get(t.id) ?? []).reduce((sum, c) => joined(sum, joined(own(c), known.get(c.id) ?? NOTHING)), NOTHING))
    }
    return known.get(id) ?? NOTHING
  }
  const first = (t: PlanTask) => t.start?.getTime() ?? t.due?.getTime() ?? under(t.id).from
  return {
    dates: t => ({ start: t.start ? dayOf(t.start.getTime()) : null, beneath: daysOf(under(t.id)) }),
    cover: tasks => daysOf(tasks.reduce((sum, t) => joined(sum, joined(own(t), under(t.id))), NOTHING)),
    unseen: id => under(id).unseen,
    byDate: (a, b) => Math.sign(first(a) - first(b)) || (a.projectId < b.projectId ? -1 : a.projectId > b.projectId ? 1 : a.number - b.number),
  }
}

/** One span over several. */
export function spanOf(spans: readonly (Days | null)[]): Days | null {
  const known = spans.filter((s): s is Days => s !== null)
  return known.length === 0 ? null : { from: known.map(s => s.from).reduce((a, b) => (a < b ? a : b)), to: known.map(s => s.to).reduce((a, b) => (a > b ? a : b)) }
}

/** Those of them with none of the others right above: what stands by itself in a list of them. */
export function topsOf(tasks: readonly PlanTask[]): PlanTask[] {
  const there = new Set(tasks.map(t => t.id))
  return tasks.filter(t => t.parentId === null || !there.has(t.parentId))
}

/** How many of what is beneath a task is out of sight and in none of the rows drawn under it. */
export const unseenBeside = (dated: Dated, id: string, rows: readonly PlanTask[]): number => dated.unseen(id) - rows.reduce((n, t) => n + dated.unseen(t.id), 0)
