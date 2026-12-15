/** A task's plan and its span with its subtasks' (adr-0098). Pure. */
import { HttpError } from 'wasp/server'

type Plan = { planStart: Date | null; planFinish: Date | null }

function toDay(value: string, what: string): Date {
  const at = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value)
  if (Number.isNaN(at.getTime())) throw new HttpError(400, `The ${what} "${value}" is not a date`)
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()))
}

/** The plan fields a change writes: a date string sets one, null clears it, absent leaves it. */
export function planDates(input: { planStart?: string | null; planFinish?: string | null }): Partial<Plan> {
  const out: Partial<Plan> = {}
  if (input.planStart !== undefined) out.planStart = input.planStart === null ? null : toDay(input.planStart, 'start date')
  if (input.planFinish !== undefined) out.planFinish = input.planFinish === null ? null : toDay(input.planFinish, 'finish date')
  if (out.planStart && out.planFinish && out.planFinish < out.planStart) {
    throw new HttpError(400, 'A plan\'s finish date cannot be before its start date')
  }
  return out
}

/** Refuses a finish before a start once a change is merged with what the task already has. */
export function refuseInvertedPlan(plan: Plan): void {
  if (plan.planStart && plan.planFinish && plan.planFinish < plan.planStart) {
    throw new HttpError(400, 'A plan\'s finish date cannot be before its start date')
  }
}

/** A task's span with its subtasks': its own plan, each end it lacks taken from the span of theirs. */
export function spanWithSubtasks(own: Plan, tasks: Plan[]): { start: Date; finish: Date; fromTasks: boolean } | null {
  const dates = tasks.flatMap(t => [t.planStart, t.planFinish]).filter((d): d is Date => d !== null)
  const min = dates.length ? new Date(Math.min(...dates.map(d => d.getTime()))) : null
  const max = dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : null
  const start = own.planStart ?? min
  const finish = own.planFinish ?? max
  if (!start || !finish) return null
  return { start, finish, fromTasks: !own.planStart && !own.planFinish }
}
