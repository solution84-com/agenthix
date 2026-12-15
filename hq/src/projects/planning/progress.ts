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
import type { TaskState } from '@prisma/client'

export type PlanTask = {
  id: string
  projectId: string
  number: number
  title: string
  parentId: string | null
  milestoneId: string | null
  state: TaskState
  archived: boolean
  /** The day its work is meant to finish. */
  due: Date | null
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

/** What a task is due for: its own milestone, else its nearest ancestor's. `holder` is the task whose it is. */
export function milestoneOf(plan: Plan, id: string): { milestone: PlanMilestone; holder: PlanTask } | null {
  const holder = upward(plan, id).find(t => t.milestoneId !== null)
  const milestone = holder && plan.milestones.get(holder.milestoneId!)
  return holder && milestone ? { milestone, holder } : null
}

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

/**
 * Why a task is at risk, in words this reader may read; null when it isn't. Whether it is, is the same for everyone.
 * One they can see is named before one they can't, and the nearest first. Of one they can't see, the milestone is named
 * only where they know it already: it is the task's own, or one they can open. `staysHere`: a run kept to its project,
 * which is told the name of nothing elsewhere (access.md A12).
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
    const words = `due ${named.days} ${named.days === 1 ? 'day' : 'days'} after ${staysHere && !sees.has(named.milestone.projectId) ? 'its milestone' : named.milestone.name}`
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
