/**
 * A conversation's members and admins, as decisions (adr-0209, adr-0208; the unit's collaboration spec, section 12 and
 * its members file). No database here.
 *
 * - Any member adds a person or an agent; only an admin removes someone else, promotes or demotes.
 * - An agent is a member that answers, never an admin.
 * - A conversation with members is never without an admin: when the last admin goes, the longest-standing person
 *   still in the organisation becomes admin; the last admin is never demoted.
 * - A home that is a person's own space never stays with someone who is no longer in the conversation: it passes to
 *   the longest-standing admin's own space, in the same step.
 */
import type { ConversationMemberRole } from '@agenthix/core'

export type MemberRole = ConversationMemberRole

export interface MemberFact {
  id: string
  personId: string | null
  agentId: string | null
  role: MemberRole
  joinedAt: Date
  /** False for a person who has left the organisation; absent means they are still in it. Never chosen to succeed. */
  active?: boolean
}

const byStanding = (a: MemberFact, b: MemberFact): number => a.joinedAt.getTime() - b.joinedAt.getTime() || a.id.localeCompare(b.id)

export function peopleOf(members: readonly MemberFact[]): MemberFact[] {
  return members.filter(m => m.personId !== null).sort(byStanding)
}

const isActive = (m: MemberFact): boolean => m.active !== false

export function adminsOf(members: readonly MemberFact[]): MemberFact[] {
  return peopleOf(members).filter(m => m.role === 'ADMIN')
}

export function memberOf(members: readonly MemberFact[], personId: string): MemberFact | null {
  return members.find(m => m.personId === personId) ?? null
}

/** The home as these decisions need it: whose own space it is, or null for a project's. */
export interface HomeOwner { spaceOf: string | null }

export interface Departure {
  /** The member row that goes. */
  leaves: MemberFact
  /** The person made admin because no admin would be left; null when one remains. */
  promote: MemberFact | null
  /** The person whose own space the home becomes, when it was the space of the one who goes; null when it stays. */
  homePassesTo: string | null
  /** Nobody is left: the conversation is deleted rather than kept with no person in it. */
  lastPerson: boolean
}

/** What a person leaving, or being removed, changes beside their own row. */
export function departureOf(members: readonly MemberFact[], personId: string, home: HomeOwner): Departure | null {
  const leaves = memberOf(members, personId)
  if (!leaves) return null
  // Only people still in the organisation are chosen, or count as staying: with none, nobody is left to hand it to.
  const staying = peopleOf(members).filter(m => m.id !== leaves.id && isActive(m))
  if (staying.length === 0) return { leaves, promote: null, homePassesTo: null, lastPerson: true }
  const admins = staying.filter(m => m.role === 'ADMIN')
  const promote = admins.length === 0 ? staying[0]! : null
  const longestAdmin = admins[0] ?? promote!
  return { leaves, promote, homePassesTo: home.spaceOf === personId ? longestAdmin.personId : null, lastPerson: false }
}

/** A conversation found with people and no admin (a row removed outside these operations): who becomes admin. */
export function missingAdmin(members: readonly MemberFact[]): MemberFact | null {
  const people = peopleOf(members)
  if (people.some(m => m.role === 'ADMIN')) return null
  return people.find(isActive) ?? null
}

export const MEMBER_REFUSALS = {
  adminOnly: 'Only an admin of this conversation can do that. Nothing was changed.',
  notAMember: 'They are not in this conversation. Nothing was changed.',
  agentNeverAdmin: 'An agent is a member that answers; it cannot be an admin. Nothing was changed.',
  lastAdmin: 'A conversation always has an admin. Make someone else an admin first. Nothing was changed.',
  removeYourself: 'To take yourself out of a conversation, leave it. Nothing was changed.',
  leftOrganisation: 'They are no longer in the organisation, so they cannot be added. Nothing was changed.',
  noSuchAgent: 'That agent no longer exists, so it cannot be added. Nothing was changed.',
  derived: "This conversation's people come from its project, so they are not changed here. Nothing was changed.",
  closed: 'This conversation is closed, so its people cannot be changed. Nothing was changed.',
  lastPerson: 'You are the last person in this conversation. Leaving it deletes it; delete it instead. Nothing was changed.',
} as const

/** Why `actor` may not change `target`'s role to `role`; null when they may. */
export function roleChangeRefusal(members: readonly MemberFact[], actorId: string, target: MemberFact, role: MemberRole): string | null {
  const actor = memberOf(members, actorId)
  if (!actor || actor.role !== 'ADMIN') return MEMBER_REFUSALS.adminOnly
  if (target.agentId !== null) return role === 'ADMIN' ? MEMBER_REFUSALS.agentNeverAdmin : null
  if (role === 'MEMBER' && target.role === 'ADMIN' && adminsOf(members).length === 1) return MEMBER_REFUSALS.lastAdmin
  return null
}

/** Why `actor` may not remove `target`; null when they may. A person takes themselves out by leaving. */
export function removalRefusal(members: readonly MemberFact[], actorId: string, target: MemberFact): string | null {
  const actor = memberOf(members, actorId)
  if (!actor || actor.role !== 'ADMIN') return MEMBER_REFUSALS.adminOnly
  if (target.personId === actorId) return MEMBER_REFUSALS.removeYourself
  return null
}
