/** The words of Now, Next and the counts over them (Home and Questions spec, H1 to H15). Pure, so the wording is tested on its own. */
import type { ExecutionState } from '@agenthix/core'
import { connectedAgentName, reportedAtText } from '@agenthix/ui/tasks'
import type { NextGroup } from '../workOrder'
import type { WorkCounts, WorkRow } from '../workTypes'

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export type CountCard = { key: 'need' | 'running' | 'late' | 'week'; label: string; /** Null while it isn't known: never shown as none. */ count: number | null; detail: string }

/** What needs them while a part of it is unread: no number, since it would be too low. `failed`: said below, with Try again. */
export const needUnread = (failed: boolean): CountCard => ({ key: 'need', label: 'Need you', count: null, detail: failed ? 'Not all of it could be read' : 'Loading…' })
/** `holding`: how many of what needs them hold up work. */
export const needCard = (need: number, holding: number): CountCard => ({
  key: 'need', label: 'Need you', count: need,
  detail: need === 0 ? 'Nothing waits for you' : holding === 0 ? 'None holds up work' : holding === need ? (need === 1 ? 'It holds up work' : 'All hold up work') : `${holding} ${holding === 1 ? 'holds' : 'hold'} up work`,
})
/** `partly`: some of the projects don't show the person their work, so nothing is said of those. */
export const runningCard = (c: WorkCounts, partly = false): CountCard => ({
  key: 'running', label: 'Running now', count: c.running, detail: c.waiting > 0 ? `${c.waiting} in line` : c.running === 0 ? partly ? 'None where you work' : 'No agent is at work' : 'None in line',
})
export const lateCard = (c: WorkCounts): CountCard => ({
  key: 'late', label: 'Late', count: c.late, detail: c.late === 0 ? 'Everything’s on time' : c.late === 1 ? `By ${some(c.latestBy, 'day')}` : `The oldest by ${some(c.latestBy, 'day')}`,
})
export const weekCard = (c: WorkCounts): CountCard => ({
  key: 'week', label: 'Due this week', count: c.dueThisWeek, detail: c.dueThisWeek === 0 ? 'Nothing more by Sunday' : c.dueToday === 0 ? 'None today' : `${c.dueToday} today`,
})

const RING: Record<NonNullable<WorkRow['doing']>, ExecutionState> = { running: 'RUNNING', waiting: 'WAITING', needsYou: 'NEEDS_YOU', failed: 'FAILED' }
export const ringOf = (r: Pick<WorkRow, 'doing'>): ExecutionState | null => (r.doing ? RING[r.doing] : null)

/** Who has it now: the agent that does it, or else its owner (H8). */
export const whoHas = (r: Pick<WorkRow, 'agent' | 'connected' | 'owner'>): string =>
  r.agent?.name ?? (r.connected ? connectedAgentName(r.connected) : r.owner.you ? 'You' : r.owner.name)

/** What is happening to it, in a few words; null where there is nothing to say, or it is said by whom it waits for. */
export function doingWords(r: WorkRow, now: Date): string | null {
  if (r.state === 'DONE') return 'Done today'
  if (r.waitsFor) return null
  switch (r.doing) {
    case 'running': return 'Running'
    case 'waiting': return 'In line to run'
    case 'failed': return 'Its run failed'
    case 'needsYou': return r.mine ? 'Needs you' : `Needs ${r.whose}`
  }
  if (r.lastHeard) return `Last heard from ${reportedAtText(r.lastHeard.at, now)}`
  return r.quietDays ? `Nothing for ${some(r.quietDays, 'day')}` : null
}

export const lateWords = (days: number): string => `${some(days, 'day')} late`

export const NEXT_LABELS: Record<NextGroup, string> = { today: 'Today', tomorrow: 'Tomorrow', week: 'This week', later: 'Later', none: 'No date' }
