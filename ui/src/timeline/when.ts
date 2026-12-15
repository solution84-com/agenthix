/** When a task is, in words and as what is drawn of it (roadmap.md RD19c). Pure. */
import { dayOf, formatDay, shortDay } from './layout'
import type { TimelineTaskData } from './types'

type Dates = Pick<TimelineTaskData, 'state' | 'start' | 'due' | 'beneath'>

/** Due before today, and not done. */
export const isLate = (task: Pick<Dates, 'state' | 'due'>, today: number): boolean => task.state !== 'DONE' && !!task.due && dayOf(task.due) < today

/** What is beneath it, where it hasn't both dates of its own to say when it is. */
export const spreadOf = ({ start, due, beneath }: Dates) => (beneath && !(start && due) ? { from: dayOf(beneath.from), to: dayOf(beneath.to) } : null)

/** Its dates in full, for a tooltip and for who can't see where its mark stands. */
export function datesInWords(task: Dates, today: number): string {
  const { start, due } = task, spread = spreadOf(task)
  const own = start && due ? `${formatDay(start)} to ${formatDay(due)}` : due ? `due ${formatDay(due)}` : start ? `starts ${formatDay(start)}` : null
  const theirs = spread && `its subtasks, ${formatDay(spread.from)}${spread.from === spread.to ? '' : ` to ${formatDay(spread.to)}`}`
  return [own, isLate(task, today) && 'late', theirs].filter(Boolean).join(', ') || 'no date'
}

/** The same at the end of a row with no chart beside it: "22 Jan – 5 Feb", "5 Mar", "Late · 11 Dec", "No date". */
export function shortDates(task: Dates, today: number): { words: string; tone: 'late' | 'own' | 'beneath' } {
  const { start, due, beneath } = task
  const between = (from: Date | string, to: Date | string) => (dayOf(from) === dayOf(to) ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`)
  const tone = isLate(task, today) ? 'late' : start || due ? 'own' : 'beneath'
  const words = start && due ? between(start, due) : due ? shortDay(due) : start ? `From ${shortDay(start)}` : beneath ? between(beneath.from, beneath.to) : 'No date'
  return { words: tone === 'late' ? `Late · ${words}` : words, tone }
}
