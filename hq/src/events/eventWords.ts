/** An event's own words on the page (Home and Questions spec, E1, E2). Pure. */
import type { EventView } from './store'
import type { WrittenKind } from './eventArgs'

export const KIND_LABELS: Record<WrittenKind, string> = { DECISION: 'Decision', RELEASE: 'Release', INCIDENT: 'Incident', PLAN_CHANGE: 'Change of plan' }

export const labelOf = (kind: string): string | null => (KIND_LABELS as Record<string, string | undefined>)[kind] ?? null

/** "Sam", "Sam and Kim", "Sam, Kim and you". */
function listed(names: readonly string[]): string {
  const said = names.map(n => (n === 'You' ? 'you' : n))
  return said.length < 2 ? said[0] ?? '' : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
}

/** Who, drawn stronger, and what they did: "Avery" + "decided, recorded by Claude Code". */
export function whoDid(e: EventView): { who: string; did: string } {
  const by = (did: string) => ({ who: e.by, did })
  switch (e.kind) {
    case 'DECISION': return e.decidedBy && e.decidedBy !== e.by ? { who: e.decidedBy, did: `decided, recorded by ${listed([e.by])}` } : by('decided')
    case 'RELEASE':
    case 'INCIDENT':
    case 'PLAN_CHANGE': return by('added this')
    case 'MILESTONE_CREATED': return by('created a milestone')
    case 'MILESTONE_RELEASED': return by('released a milestone')
    case 'MILESTONE_MOVED': return by('moved a milestone')
    case 'SPRINT_STARTED': return by('started a sprint')
    case 'SPRINT_FINISHED': return by('finished a sprint')
    case 'PEOPLE_ADDED':
      if (e.tookOver) return by('took over the project, as an organisation admin')
      return by(e.bySelf ? 'joined the project' : `added ${listed(e.people)}`)
    case 'PEOPLE_REMOVED': return by(e.bySelf ? 'left the project' : `removed ${listed(e.people)}`)
    case 'AGENTS_ADDED': return by(`added ${listed(e.agents)}`)
    case 'AGENTS_REMOVED': return by(`removed ${listed(e.agents)}`)
    case 'LEAD_CHANGED':
      if (e.people.length === 0) return by('left the project without a lead')
      return by(e.bySelf ? 'became the lead' : `made ${listed(e.people)} the lead`)
  }
}

const dayText = (iso: string, now: Date) => {
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

/** The dates under a milestone's or a sprint's name; null when it has none to say. */
export function datesOf(e: Pick<EventView, 'kind' | 'from' | 'to'>, now: Date = new Date()): string | null {
  const [from, to] = [e.from && dayText(e.from, now), e.to && dayText(e.to, now)]
  if (e.kind === 'MILESTONE_CREATED') return to && `Planned for ${to}`
  if (e.kind === 'MILESTONE_MOVED') {
    if (from && to) return `From ${from} to ${to}`
    return to ? `To ${to}. It had no date` : `It has no date now. It was ${from}`
  }
  return (e.kind === 'SPRINT_STARTED' || e.kind === 'SPRINT_FINISHED') && from && to ? `${from} to ${to}` : null
}

export const timeText = (iso: string): string => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

const localDay = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** "Today, Wed 23 Dec", in the reader's own time; the year where it isn't this one. */
export function dayHeading(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  const date = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).replace(',', '')
  return localDay(d) === localDay(now) ? `Today, ${date}` : date
}

/** Newest first, as given, under the reader's own days. */
export function byDay(events: readonly EventView[]): { day: string; events: EventView[] }[] {
  const days: { day: string; events: EventView[] }[] = []
  for (const e of events) {
    const day = localDay(new Date(e.at))
    if (days.at(-1)?.day === day) days.at(-1)!.events.push(e)
    else days.push({ day, events: [e] })
  }
  return days
}

/** "Replaced by a decision at 18:41", with the day when that is another one. */
export function replacedWords(e: Pick<EventView, 'at' | 'replacedBy'>, now: Date = new Date()): string {
  const by = e.replacedBy!
  const what = labelOf(by.kind)?.toLowerCase() ?? 'event'
  const sameDay = localDay(new Date(by.at)) === localDay(new Date(e.at))
  return `Replaced by ${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what} ${sameDay ? `at ${timeText(by.at)}` : `on ${dayHeading(by.at, now).replace(/^Today, /, '')}, ${timeText(by.at)}`}`
}
