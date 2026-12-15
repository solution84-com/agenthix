/**
 * The words of a project's Overview (roadmap.md RD13 to RD17): what each row under Needs attention is called and why it
 * is there, and how far off a milestone is. Pure, so the wording is tested on its own.
 */
import { plainReason } from '@agenthix/ui/tasks'
import type { PillTone } from '@agenthix/ui/primitives'
import type { AttentionRow, OverviewMilestone } from '../../planning/overviewRead'

const DAY = 86_400_000
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The reader's own day, `YYYY-MM-DD`: a due date is a day, not a moment. */
export function localDay(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** "14 Mar", with the year only where it isn't this one's or the next twelve months'. */
export function dayWords(day: string, today: string): string {
  const far = Math.abs(Date.parse(day) - Date.parse(today)) > 365 * DAY
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(far ? { year: 'numeric' } : {}) })
}

/** "in 13 weeks", "in a year", "today", "3 days ago". */
export function awayWords(day: string, today: string): string {
  const days = Math.round((Date.parse(day) - Date.parse(today)) / DAY)
  const n = Math.abs(days)
  if (days === 0) return 'today'
  const years = Math.round(n / 365)
  const far = n < 14 ? some(n, 'day') : n < 364 ? some(Math.round(n / 7), 'week') : years === 1 ? 'a year' : some(years, 'year')
  return days > 0 ? `in ${far}` : `${far} ago`
}

/** "just now", "20 minutes", "3 hours", "5 days". */
export function sinceWords(at: string | Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return some(minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? some(hours, 'hour') : some(Math.floor(hours / 24), 'day')
}

/** Whose it is, as a card says: "Ours", its project's name, or that it can't be seen (access.md A14). */
export function whoseMilestone(m: Pick<OverviewMilestone, 'ours' | 'milestone'>): string {
  return m.ours ? 'Ours' : m.milestone.project?.name ?? "In a project you can't see"
}

export function whenMilestone(date: string | null, today: string): string {
  return date ? `${dayWords(date, today)} · ${awayWords(date, today)}` : 'No date'
}

/** "of all of it" for the project's own; "of our part" for another's. */
export const shareWords = (m: Pick<OverviewMilestone, 'whole'>) => (m.whole ? 'of all of it' : 'of our part')

export type RowWords = { pill: string; tone: PillTone; why: string }

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const agentOf = (row: { agent: { name: string } | null }) => row.agent?.name ?? 'Its agent'

function waitingWhy(row: Extract<AttentionRow, { kind: 'waiting' }>): string {
  switch (row.ask) {
    case 'approval': return `${agentOf(row)} asks for ${row.forYou ? 'your' : 'an'} okay`
    case 'access': return 'Whoever it was done for can no longer work here. Choose someone else'
    case 'limit': return row.why ? sentence(plainReason(row.why)) : `${agentOf(row)} stopped at its limit`
    case 'answer': return row.why ? sentence(plainReason(row.why)) : `${agentOf(row)} asked ${row.forYou ? 'you ' : ''}something`
  }
}

/** What a row says under its title: a pill, then the reason. */
export function attentionWords(row: AttentionRow, now: Date): RowWords {
  switch (row.kind) {
    case 'waiting': return { pill: 'Waiting', tone: 'neutral', why: `${waitingWhy(row).replace(/\.$/, '')} · ${sinceWords(row.since, now)}` }
    case 'failed': return { pill: 'Failed', tone: 'danger', why: row.why ? sentence(plainReason(row.why)) : `${agentOf(row)}'s run failed` }
    case 'noAgent': return { pill: "Couldn't start", tone: 'warning', why: 'It has no agent' }
    case 'held': return { pill: 'Waiting for you', tone: 'neutral', why: `${row.changedBy} changed what it says` }
    case 'late': return { pill: 'Late', tone: 'warning', why: `Was due ${dayWords(row.due, localDay(now))}${row.agent ? '' : ' · no agent'}` }
    case 'atRisk': return { pill: 'At risk', tone: 'warning', why: row.why }
  }
}

/** Where a task, a milestone and the roadmap open, from a place's own address. */
export const taskIn = (home: string, key: string, waiting = false) => `${home}?tool=tasks&task=${encodeURIComponent(key)}${waiting ? '&at=waiting' : ''}`

/** A card may be another project's (At risk): its key says which. */
export function taskHref(home: string, ownKey: string, key: string, waiting = false): string {
  const project = key.slice(0, key.lastIndexOf('-'))
  return taskIn(project === ownKey ? home : `/projects/${project}`, key, waiting)
}

/** A milestone the reader can open has its page, by its key as a task has; another leads to this project's roadmap. */
export function milestoneHref(home: string, m: OverviewMilestone['milestone']): string {
  return m.key ? `/milestones/${encodeURIComponent(m.key)}` : `${home}?tool=roadmap`
}
