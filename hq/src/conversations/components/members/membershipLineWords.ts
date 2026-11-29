/**
 * The words of hq's membership lines and the newcomer's line (the unit's collaboration members spec), apart from React.
 * hq stores ids only: each person is named here, the viewer "You" (or "you" after a verb), an agent by its name.
 */
import type { MembershipLine, NewcomerLine } from '@agenthix/core'

/** A NOTICE's membership line, when its body is one; null for any other notice. */
export function membershipOf(body: unknown): MembershipLine | null {
  const m = (body as { membership?: Partial<MembershipLine> } | null)?.membership
  if (!m || typeof m !== 'object' || typeof m.change !== 'string' || typeof m.at !== 'string') return null
  if (m.byUserId !== null && typeof m.byUserId !== 'string') return null
  return m as MembershipLine
}

/** A NOTICE's newcomer's line, when its body is one. */
export function newcomerOf(body: unknown): NewcomerLine | null {
  const n = (body as { newcomer?: Partial<NewcomerLine> } | null)?.newcomer
  return n && typeof n === 'object' && Array.isArray(n.places) ? (n as NewcomerLine) : null
}

/** Names someone by id as the subject of a sentence ("You", "Mia", "Former member"). */
export type Namer = (personId: string) => string

const object = (name: string) => (name === 'You' ? 'you' : name)

/**
 * The line's words, before its time and after it: "Sam added Leo", "Leo was removed by Sam" with "Their work in this
 * conversation stopped." Null when it names an agent the screen cannot name, or a change it does not know: the line's
 * own words stand then.
 */
export function membershipWords(line: MembershipLine, name: Namer, agentName: (id: string) => string | null): { main: string; tail?: string } | null {
  const by = line.byUserId ? name(line.byUserId) : null
  const who = line.agentId ? agentName(line.agentId) : line.personId ? name(line.personId) : null
  if (!who && line.change !== 'home_passed') return null
  const whom = who ? object(who) : ''
  switch (line.change) {
    case 'added':
      return { main: by ? `${by} added ${whom}` : `${who} was added` }
    case 'removed':
      if (line.agentId) return { main: by ? `${by} removed ${whom}` : `${who} was removed` }
      return { main: by ? `${who} ${who === 'You' ? 'were' : 'was'} removed by ${object(by)}` : `${who} was removed`, tail: `${who === 'You' ? 'Your' : 'Their'} work in this conversation stopped.` }
    case 'left':
      return { main: `${who} left` }
    case 'left_organisation':
      return { main: `${who} left the organisation` }
    case 'made_admin':
      return by
        ? { main: `${by} made ${whom} an admin` }
        : { main: `${who} ${who === 'You' ? 'are' : 'is'} now an admin`, tail: 'No admin was left, so the longest-standing member became one.' }
    case 'made_member':
      return { main: by ? `${by} made ${whom} a member again` : `${who} ${who === 'You' ? 'are' : 'is'} a member again` }
    case 'home_passed': {
      if (!line.personId || !line.toPersonId) return null
      const space = (id: string) => { const n = name(id); return n === 'You' ? 'your own space' : `${n}’s space` }
      return { main: `The home passed from ${space(line.personId)} to ${space(line.toPersonId)}` }
    }
    default:
      return null
  }
}
