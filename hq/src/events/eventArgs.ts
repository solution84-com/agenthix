/** What a written event may hold: pure, so the form, the operation and the tool share one rule. */
import { webAddress } from '../questions/questionArgs'

export const WRITTEN_KINDS = ['DECISION', 'RELEASE', 'INCIDENT', 'PLAN_CHANGE'] as const
export type WrittenKind = (typeof WRITTEN_KINDS)[number]
export const isWritten = (kind: string): kind is WrittenKind => (WRITTEN_KINDS as readonly string[]).includes(kind)

export const EVENT_TITLE_MAX = 300
export const REASON_MAX = 4_000
export const LINK_MAX = 2_000
export const SEARCH_MAX = 200

/** Why it can't be added, and which of its fields that is about. */
type Refused = { refusal: string; field: 'kind' | 'title' | 'reason' | 'link' }
export type ParsedEvent = { kind: WrittenKind; title: string; reason: string | null; link: string | null }

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export function parseEvent(given: { kind?: unknown; title?: unknown; reason?: unknown; link?: unknown }): ParsedEvent | Refused {
  const kind = text(given.kind)
  if (!isWritten(kind)) return { refusal: 'Choose a decision, a release, an incident or a change of plan', field: 'kind' }
  const title = text(given.title)
  const reason = text(given.reason)
  const link = text(given.link)
  if (!title) return { refusal: kind === 'DECISION' ? 'Say what was decided' : 'Say what happened', field: 'title' }
  if (title.length > EVENT_TITLE_MAX) return { refusal: `What happened is at most ${EVENT_TITLE_MAX} characters. Put the rest in why`, field: 'title' }
  if (kind === 'DECISION' && !reason) return { refusal: 'Say why it was decided', field: 'reason' }
  if (reason.length > REASON_MAX) return { refusal: `Why is at most ${REASON_MAX} characters`, field: 'reason' }
  const address = link ? webAddress(link) : null
  if (link && (!address || address.length > LINK_MAX)) return { refusal: 'The link must be a web address, starting with https://', field: 'link' }
  return { kind, title, reason: reason || null, link: address }
}
