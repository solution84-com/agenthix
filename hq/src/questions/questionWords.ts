/** A question's own words on its card, and the order questions wait in (N1). Pure. */
import type { TaskWaitsFor } from './waiting'
import type { QuestionView } from './operations'

const day = (iso: string) => new Date(`${iso}T00:00:00`)

export function byDay(iso: string, now: Date = new Date()): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((day(iso).getTime() - today.getTime()) / 86_400_000)
  if (days === 0) return 'Today'
  const date = day(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return days < 0 ? `Was needed by ${date}` : date
}

export function timeNeeded(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`
}

/** An estimate of ten hours or more is said in whole hours: more would look exact. */
const roughly = (minutes: number) => (minutes < 600 ? minutes : Math.round(minutes / 60) * 60)

/** The same for a screen reader: "6 hours", "1 hour 30 minutes". */
function timeInFull(minutes: number): string {
  const said = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? '' : 's'}` : null)
  return [said(Math.floor(minutes / 60), 'hour'), said(minutes % 60, 'minute')].filter(Boolean).join(' ')
}

/** A badge's words, and what a screen reader says in their place. */
export type BadgeWords = { shown: string; said: string }

/** How much work waits for the answer; nothing for a question that holds up none. */
export function blocksWords(q: Pick<QuestionView, 'holdsUpWork' | 'heldUpMinutes'>): BadgeWords | null {
  if (!q.holdsUpWork) return null
  if (!q.heldUpMinutes) return { shown: 'Blocks work', said: 'Holding up work' }
  const minutes = roughly(q.heldUpMinutes)
  return { shown: `Blocks ${timeNeeded(minutes)}`, said: `Holding up about ${timeInFull(minutes)} of work` }
}

/** How long the answer takes, where the agent said. */
export function takesWords(q: Pick<QuestionView, 'estimateMinutes' | 'forMe'>): BadgeWords | null {
  if (!q.estimateMinutes) return null
  const minutes = roughly(q.estimateMinutes)
  return { shown: `Takes ${timeNeeded(minutes)}`, said: `About ${timeInFull(minutes)} of ${q.forMe ? 'your' : 'their'} time` }
}

/** Beside the badges. On a page already in its project the project is left out, and one for the person says so, beside others that wait for someone else. "Spring launch · Mon 28 Dec". */
export function questionFacts(q: QuestionView, { project, now }: { project: boolean; now?: Date }): string {
  return [project ? q.project.name : q.forMe ? 'Waiting for you' : null, q.neededBy ? byDay(q.neededBy, now) : null].filter(Boolean).join(' · ')
}

/** Whether it can still be answered: a closed project asks nobody. */
export const isWaiting = (q: Pick<QuestionView, 'state' | 'closed'>): boolean => q.state === 'OPEN' && !q.closed

/** "3 to answer · about 12 min", or "12 min or more" when some say no time. */
export function waitingWords(waiting: readonly Pick<QuestionView, 'estimateMinutes'>[]): string {
  const minutes = waiting.reduce((sum, q) => sum + (q.estimateMinutes ?? 0), 0)
  const time = minutes === 0 ? null : waiting.every(q => q.estimateMinutes) ? `about ${timeNeeded(minutes)}` : `${timeNeeded(minutes)} or more`
  return [`${waiting.length} to answer`, time].filter(Boolean).join(' · ')
}

/** An answer in one line: what was chosen, then the note. */
export const answerWords = (a: QuestionView['answer']): string => (a ? [a.options.join('; '), a.text].filter(Boolean).join('. ') : '')

/** What came of it, as its card says it. */
export function outcomeWords(q: QuestionView): string {
  const who = q.forMe ? 'You' : q.forName
  const said = answerWords(q.answer)
  if (q.state === 'DISMISSED') return `${who} dismissed it.`
  if (q.state === 'NOT_THEIRS') return q.forMe ? 'You said it is for someone else. The agent can ask them.' : `It isn’t for ${who} to answer. The agent can ask someone else.`
  if (q.state === 'CLOSED') return `Answered in chat: ${said}`
  if (q.state === 'WITHDRAWN') return q.withdrawnReason ? `The agent withdrew it: ${q.withdrawnReason}` : 'The agent withdrew it. It needs no answer.'
  return q.state === 'ANSWERED' ? `${who} answered: ${said}` : `Waiting for ${q.forMe ? 'you' : q.forName}.`
}

/** Whom these questions keep their task waiting for: everyone with an open one that holds up work (O10). */
export function waitsForOf(list: readonly QuestionView[]): TaskWaitsFor {
  const holding = list.filter(q => q.state === 'OPEN' && q.holdsUpWork && !q.closed)
  return { you: holding.some(q => q.forMe), others: [...new Set(holding.filter(q => !q.forMe).map(q => q.forName))] }
}

/** What holds up work first, then the nearest date, then the oldest. */
export function inOrder<T extends Pick<QuestionView, 'holdsUpWork' | 'neededBy' | 'createdAt'>>(list: readonly T[]): T[] {
  return [...list].sort((a, b) =>
    Number(b.holdsUpWork) - Number(a.holdsUpWork)
    || (a.neededBy ?? '9999').localeCompare(b.neededBy ?? '9999')
    || a.createdAt.localeCompare(b.createdAt))
}

/** Said instead of cutting the end off what they wrote. */
export const tooLongWords = (over: number, max: number): string =>
  `That is ${over.toLocaleString('en-GB')} character${over === 1 ? '' : 's'} too long. There is room for ${max.toLocaleString('en-GB')}.`
