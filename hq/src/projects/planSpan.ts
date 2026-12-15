/** A task's plan dates (adr-0098). Pure. */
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
