/**
 * Every figure of a plan, worked out here and nowhere else (tasks.md T6, roadmap.md RD5 and RD12, access.md A14): what
 * is beneath a task and how far it is, whose milestone a task is due for, whether it is at risk and why, and how much of
 * it the reader can't see. Pure, over a plan already read (`planRead.ts`). What the reader can't see leaves here only as
 * a number, or as words that name nothing: every function that says anything takes `sees`, the projects whose tasks
 * they see.
 *
 * A task put away unfinished is in no figure: nobody is doing it. One put away once done still counts as done, since the
 * finished-task archive puts those away by itself and a total must not shrink as the work is finished.
 */
import type { TaskState, TaskTypeKind } from '@prisma/client'

export type PlanTask = {
  id: string
  projectId: string
  number: number
  title: string
  /** What its type is, whatever it is called; a task from before types is a Task. */
  kind: TaskTypeKind
  parentId: string | null
  milestoneId: string | null
  /** When it became operational; null when it isn't by itself. Never with a milestone. */
  operationalSince: Date | null
  state: TaskState
  archived: boolean
  /** The days its work is meant to start and to finish. */
  start: Date | null
  due: Date | null
  /** Its place in its project's one order, compared as text; a task written before it had one has none, and comes after. */
  rank: string | null
}

export type PlanMilestone = { id: string; projectId: string; name: string; date: Date | null; releasedAt: Date | null }

export type Plan = {
  tasks: ReadonlyMap<string, PlanTask>
  /** The tasks directly beneath each, in their order. */
  children: ReadonlyMap<string, readonly PlanTask[]>
  milestones: ReadonlyMap<string, PlanMilestone>
}

/** The projects whose tasks the reader sees (`taskProjectsFilter`). */
export type Sees = ReadonlySet<string>
export type Count = { done: number; total: number }
/**
 * A count of everything, with how many stand in each open state of those the reader sees. What is left of the total is
 * open and out of their sight, and no state is said of it.
 */
export type Progress = Count & { backlog: number; todo: number; inProgress: number }

export function planOf(tasks: readonly PlanTask[], milestones: readonly PlanMilestone[]): Plan {
  const children = new Map<string, PlanTask[]>()
  for (const t of tasks) {
    if (t.parentId === null) continue
    const beside = children.get(t.parentId)
    if (beside) beside.push(t)
    else children.set(t.parentId, [t])
  }
  return { tasks: new Map(tasks.map(t => [t.id, t])), children, milestones: new Map(milestones.map(m => [m.id, m])) }
}

/** Whether it is part of the plan at all: see the header for what was put away. */
export const isPlanned = (t: Pick<PlanTask, 'archived' | 'state'>): boolean => !t.archived || t.state === 'DONE'

/** Everything beneath a task, nearest first, each once and never the task itself, even in a circle written by hand. */
export function beneath(plan: Plan, id: string): PlanTask[] {
  const met = new Set([id])
  const out: PlanTask[] = []
  let level: readonly PlanTask[] = plan.children.get(id) ?? []
  while (level.length > 0) {
    const fresh = level.filter(t => !met.has(t.id) && met.add(t.id))
    out.push(...fresh)
    level = fresh.flatMap(t => plan.children.get(t.id) ?? [])
  }
  return out
}

/** A task and what it is under, nearest first, as far as the plan read goes. */
export function upward(plan: Plan, id: string): PlanTask[] {
  const out: PlanTask[] = []
  const met = new Set<string>()
  for (let t = plan.tasks.get(id); t && !met.has(t.id); t = t.parentId === null ? undefined : plan.tasks.get(t.parentId)) {
    met.add(t.id)
    out.push(t)
  }
  return out
}

/**
 * Something said of each task from what is said of the one it is under, worked out once for each however many are asked
 * about: so a chain costs what it is long. `stops`: one that needs nothing from above. A circle written by hand is cut
 * where it is met again.
 */
export function fromAbove<T>(plan: Plan, say: (t: PlanTask, above: T | null) => T | null, stops: (t: PlanTask) => boolean = () => false): (id: string) => T | null {
  const said = new Map<string, T | null>()
  return (id) => {
    const path: PlanTask[] = []
    const met = new Set<string>()
    let t = plan.tasks.get(id)
    while (t && !said.has(t.id) && !met.has(t.id)) {
      met.add(t.id)
      path.push(t)
      t = stops(t) || t.parentId === null ? undefined : plan.tasks.get(t.parentId)
    }
    let above: T | null = t ? said.get(t.id) ?? null : null
    for (const one of path.reverse()) {
      above = say(one, above)
      said.set(one.id, above)
    }
    return said.get(id) ?? null
  }
}

export function countOf(tasks: readonly PlanTask[]): Count {
  const planned = tasks.filter(isPlanned)
  return { done: planned.filter(t => t.state === 'DONE').length, total: planned.length }
}

/** How far what is beneath a task is: the same for everyone, and never the task itself. */
export const progressOf = (plan: Plan, id: string): Count => countOf(beneath(plan, id))

/** `progressOf`, with where the open ones the reader sees stand. */
export function progressByState(plan: Plan, id: string, sees: Sees): Progress {
  const under = beneath(plan, id)
  const seen = under.filter(t => isPlanned(t) && sees.has(t.projectId))
  const at = (state: TaskState) => seen.filter(t => t.state === state).length
  return { ...countOf(under), backlog: at('BACKLOG'), todo: at('TODO'), inProgress: at('IN_PROGRESS') }
}

/** How many of these the reader can't see. */
export const unseenOf = (tasks: readonly PlanTask[], sees: Sees): number => tasks.filter(t => isPlanned(t) && !sees.has(t.projectId)).length

type DueForMilestone = { milestone: PlanMilestone; holder: PlanTask }
type Operational = { since: Date; holder: PlanTask }
type Due = DueForMilestone | Operational
/** Kept for as long as its plan is: every figure asks it of every task. */
const dueIn = new WeakMap<Plan, (id: string) => Due | null>()

/** What a task is due for: its own milestone, or that it is operational, else its nearest ancestor's. `holder` is the task whose it is. */
function dueOf(plan: Plan, id: string): Due | null {
  let due = dueIn.get(plan)
  if (!due) {
    due = fromAbove<Due>(plan, (t, above) => {
      if (t.operationalSince !== null) return { since: t.operationalSince, holder: t }
      if (t.milestoneId === null) return above
      const milestone = plan.milestones.get(t.milestoneId)
      return milestone ? { milestone, holder: t } : null
    }, t => t.milestoneId !== null || t.operationalSince !== null)
    dueIn.set(plan, due)
  }
  return due(id)
}

/** The milestone a task is due for; null where it is operational or has none. */
export function milestoneOf(plan: Plan, id: string): DueForMilestone | null {
  const due = dueOf(plan, id)
  return due && 'milestone' in due ? due : null
}

/** Since when a task is operational, by itself or from above; null where it is due for a milestone or for nothing. */
export function operationalOf(plan: Plan, id: string): Operational | null {
  const due = dueOf(plan, id)
  return due && 'since' in due ? due : null
}

/** In a milestone's place, for what is operational: no milestone has it as its id. */
export const OPERATIONAL = 'operational'
/** What a task is due for, to tell tasks due for the same from others: a milestone's id, OPERATIONAL, or nothing. */
export const dueKeyOf = (plan: Plan, id: string): string | undefined =>
  milestoneOf(plan, id)?.milestone.id ?? (operationalOf(plan, id) ? OPERATIONAL : undefined)

const DAY_MS = 86_400_000

/** How many days after its milestone a task is due; null when there is nothing to compare, or it isn't after. */
function daysLate(plan: Plan, t: PlanTask): number | null {
  if (t.archived || t.state === 'DONE' || t.due === null) return null
  const milestone = milestoneOf(plan, t.id)?.milestone
  // A released one compares nothing (RD11).
  if (!milestone || milestone.date === null || milestone.releasedAt !== null) return null
  const days = Math.round((t.due.getTime() - milestone.date.getTime()) / DAY_MS)
  return days > 0 ? days : null
}

/** What is said of a milestone to everyone who sees it or a task due for it: the same numbers, whoever looks and whatever is filtered (RD5). */
export type MilestoneTotal = Count & { /** How many of its tasks are themselves due after it; what those are under is not counted again. */ atRisk: number }

/** `inIt`: everything due for the milestone (`tasksIn`). It takes no reader on purpose. */
export const milestoneTotal = (plan: Plan, inIt: readonly PlanTask[]): MilestoneTotal =>
  ({ ...countOf(inIt), atRisk: inIt.filter(t => daysLate(plan, t) !== null).length })

/** A milestone's total as one project reads it: its own tasks, and every other's. A side with no tasks is null. */
export type Split = { here: Count | null; others: Count | null }

export function splitBy(inIt: readonly PlanTask[], projectId: string): Split {
  const side = (here: boolean) => {
    const count = countOf(inIt.filter(t => (t.projectId === projectId) === here))
    return count.total > 0 ? count : null
  }
  return { here: side(true), others: side(false) }
}

/**
 * Why a task is at risk, in words this reader may read; null when it isn't. Whether it is, is the same for everyone.
 * One they can see is named before one they can't, and the nearest first. Of one they can't see, the milestone is named
 * only where they know it already: it is the task's own, or one they can open. `staysHere`: a run kept to its project,
 * which is told the name of nothing elsewhere, nor how many days after it, from which its date could be worked out (access.md A12).
 */
export function riskOf(plan: Plan, id: string, sees: Sees, staysHere = false): string | null {
  const task = plan.tasks.get(id)
  if (!task) return null
  const late = [task, ...beneath(plan, id)].flatMap((t) => {
    const days = daysLate(plan, t)
    return days === null ? [] : [{ task: t, days, milestone: milestoneOf(plan, t.id)!.milestone }]
  })
  if (late.length === 0) return null
  const named = late.find(l => l.task.id === id || sees.has(l.task.projectId))
  if (named) {
    const words = staysHere && !sees.has(named.milestone.projectId) ? 'due after its milestone' : `due ${named.days} ${named.days === 1 ? 'day' : 'days'} after ${named.milestone.name}`
    return named.task.id === id ? `D${words.slice(1)}` : `${named.task.title} is ${words}`
  }
  const own = milestoneOf(plan, id)?.milestone.id
  const known = late.find(l => (l.milestone.id === own && !staysHere) || sees.has(l.milestone.projectId))
  return `A subtask you can't see is due after ${known ? known.milestone.name : 'its milestone'}`
}

/**
 * Some of what is out of the reader's sight: the task that was put there, and how many of those counted came with it.
 * `taskId` is never sent to them. `direct`: it was put right here, so it can be taken off here.
 */
export type OutOfSight = { taskId: string; direct: boolean; count: number }

function outOfSight(plan: Plan, tops: readonly PlanTask[], sees: Sees, counts: (t: PlanTask) => boolean, direct: (t: PlanTask) => boolean): OutOfSight[] {
  const out: OutOfSight[] = []
  const met = new Set<string>()
  const walk = (tasks: readonly PlanTask[]) => {
    for (const t of tasks) {
      if (met.has(t.id) || !counts(t)) continue
      met.add(t.id)
      if (sees.has(t.projectId)) {
        walk(plan.children.get(t.id) ?? [])
        continue
      }
      const under = beneath(plan, t.id).filter(x => counts(x) && !met.has(x.id))
      for (const x of under) met.add(x.id)
      const count = unseenOf([t, ...under], sees)
      if (count > 0) out.push({ taskId: t.id, direct: direct(t), count })
    }
  }
  walk(tops)
  return out
}

/** What is beneath a task out of the reader's sight, by the task that was put there. Their counts add up to `unseenOf`. */
export const outOfSightBeneath = (plan: Plan, id: string, sees: Sees): OutOfSight[] =>
  outOfSight(plan, plan.children.get(id) ?? [], sees, t => t.id !== id, t => t.parentId === id)

/** Everything due for a milestone: with it, or under something that has it and no other of its own nearer. */
export const tasksIn = (plan: Plan, milestoneId: string): PlanTask[] =>
  [...plan.tasks.values()].filter(t => milestoneOf(plan, t.id)?.milestone.id === milestoneId)

/** The same for a milestone: those out of sight that are in it, by the task whose milestone or parent put them there. */
export function outOfSightIn(plan: Plan, milestoneId: string, sees: Sees): OutOfSight[] {
  const inIt = new Set(tasksIn(plan, milestoneId).map(t => t.id))
  return outOfSight(plan, [...plan.tasks.values()].filter(t => t.milestoneId === milestoneId), sees, t => inIt.has(t.id), t => t.milestoneId === milestoneId)
}
