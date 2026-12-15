/** What a roadmap says of a milestone, in words (roadmap.md RD3, RD5): pure, over the server's answer. */
import { planDay } from './components/planDay'
import type { RoadmapSection } from './roadmapRead'

export const dayWords = (day: string | Date | null | undefined) => (day ? planDay(day) : 'No date')
/** The day it was released where the reader is: a moment, where a plan's dates are days. */
export const releasedDay = (at: Date | string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** "14 Mar 2027 · Leadership": whose it is, where that isn't the project looked at and the person can open it. */
export function sectionMeta({ milestone: m }: RoadmapSection, only?: string): string {
  const when = m.releasedAt ? `Released ${releasedDay(m.releasedAt)}` : dayWords(m.date)
  return m.project && m.project.id !== only ? `${when} · ${m.project.name}` : when
}

/** What the count is of, where it isn't all of it; by whom it is looked at. */
export const partWords = (s: Pick<RoadmapSection, 'whole'>, only?: string): string | undefined =>
  (s.whole ? undefined : only ? 'our part' : 'your part')

/** What an open section with no card says. */
export function noCardsWords(s: Pick<RoadmapSection, 'progress' | 'unseen'>): string {
  return s.progress.total > 0 ? "Everything in it is in projects you can't see." : 'Nothing in it yet.'
}

/** One section's own key. One the person can't open has no id, and is there because a task of theirs is in it. */
export const sectionKey = (s: RoadmapSection): string => s.milestone.id ?? `by:${s.cards[0]?.id ?? s.milestone.name}`
