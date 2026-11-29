/**
 * A conversation's member rows, changed (adr-0209, adr-0208; the unit's collaboration members): adding a person or an
 * agent, making someone an admin or a member again, removing, leaving. Each runs under the conversation's row lock,
 * so two changes at once cannot leave it without an admin, and whatever a departure brings with it — the next admin,
 * a space home passing on — is written in the same transaction. The decisions are `roles.ts`.
 *
 * A PERSON home's own space is its row's `openedById`: the home is that person's space. When the home passes on, that
 * field moves to the new person, so everything that reads the home (its place, its turns' authority, who pays) follows
 * in the same step and the home is never the space of someone who is not in the conversation (adr-0208).
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import {
  MEMBER_REFUSALS, departureOf, memberOf, missingAdmin, removalRefusal, roleChangeRefusal,
  type Departure, type MemberFact, type MemberRole,
} from './roles'
import { CONVERSATION_NOT_FOUND } from '../readingRule'
import { WrittenLines, writeMembershipLine } from './lines'

type Tx = Prisma.TransactionClient

const MEMBER_SELECT = { id: true, personId: true, agentId: true, role: true, joinedAt: true, person: { select: { deactivatedAt: true } } } as const

type MemberRow = { id: string; personId: string | null; agentId: string | null; role: MemberRole; joinedAt: Date; person: { deactivatedAt: Date | null } | null }

/** A member row as the decisions read it: whether its person is still in the organisation included. */
export function memberFact({ person, ...row }: MemberRow): MemberFact {
  return { ...row, active: person === null || person.deactivatedAt === null }
}

interface Locked { id: string; home: 'PERSON' | 'PROJECT' | 'TASK'; openedById: string; status: string; members: MemberFact[] }

/**
 * The conversation and its members under its row lock, as `actorId` may change them: a member of a conversation that
 * has members of its own and is not closed. Anyone else is told it does not exist. A conversation found with people
 * and no admin (a row that went with its person, outside these operations) is given its longest-standing person first.
 */
async function locked(tx: Tx, conversationId: unknown, actorId: string, written: WrittenLines): Promise<Locked> {
  if (typeof conversationId !== 'string' || conversationId === '') throw new HttpError(404, CONVERSATION_NOT_FOUND)
  await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
  const found = await tx.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, home: true, openedById: true, status: true, members: { select: MEMBER_SELECT } },
  })
  if (!found) throw new HttpError(404, CONVERSATION_NOT_FOUND)
  const row = { ...found, members: found.members.map(memberFact) }
  if (row.home !== 'TASK' && !memberOf(row.members, actorId)) throw new HttpError(404, CONVERSATION_NOT_FOUND)
  if (row.home === 'TASK') throw new HttpError(409, MEMBER_REFUSALS.derived)
  if (row.status === 'CLOSED') throw new HttpError(409, MEMBER_REFUSALS.closed)
  const heir = missingAdmin(row.members)
  if (heir) {
    await tx.conversationMember.update({ where: { id: heir.id }, data: { role: 'ADMIN' } })
    heir.role = 'ADMIN'
    await writeMembershipLine(tx, row.id, { change: 'made_admin', byUserId: null, personId: heir.personId! }, written)
  }
  return row
}

import type { MembershipChange } from '@agenthix/core'

export type { MembershipChange }

/** Once the change has committed, its lines go to the conversation's screens. */
async function sent<T>(written: WrittenLines, change: Promise<T>): Promise<T> {
  const done = await change
  written.send()
  return done
}

export const AGENT_CONVERSATION_IS_ITS_PERSONS = "An agent conversation is its person's alone: nobody can be added to it. Nothing was changed."

const unchanged = (conversationId: string): MembershipChange => ({ conversationId, affected: [], promotedPersonId: null, homePassedTo: null })

/** Adds a person, as a member. Anyone in the organisation can be added, whatever the home; any member adds. Adding someone already in changes nothing. */
export async function addPerson(conversationId: unknown, actorId: string, personId: unknown): Promise<MembershipChange> {
  if (typeof personId !== 'string' || personId === '') throw new HttpError(400, 'Say who to add. Nothing was changed.')
  const written = new WrittenLines()
  return sent(written, prisma.$transaction(async (tx) => {
    const conversation = await locked(tx, conversationId, actorId, written)
    // An agent conversation is its run's person's alone: nobody joins one (agentConversations/).
    if (await tx.agentConversation.findUnique({ where: { conversationId: conversation.id }, select: { conversationId: true } })) throw new HttpError(409, AGENT_CONVERSATION_IS_ITS_PERSONS)
    if (memberOf(conversation.members, personId)) return unchanged(conversation.id)
    const person = await tx.user.findUnique({ where: { id: personId }, select: { deactivatedAt: true } })
    if (!person || person.deactivatedAt !== null) throw new HttpError(409, MEMBER_REFUSALS.leftOrganisation)
    await tx.conversationMember.create({ data: { conversationId: conversation.id, personId, role: 'MEMBER', addedById: actorId } })
    await writeMembershipLine(tx, conversation.id, { change: 'added', byUserId: actorId, personId }, written)
    return { ...unchanged(conversation.id), affected: [personId] }
  }))
}

/** Adds an agent, always as a member; to a conversation of people only, as its lead. */
export async function addAgent(conversationId: unknown, actorId: string, agentId: unknown): Promise<MembershipChange> {
  if (typeof agentId !== 'string' || agentId === '') throw new HttpError(400, 'Say which agent to add. Nothing was changed.')
  const written = new WrittenLines()
  return sent(written, prisma.$transaction(async (tx) => {
    const conversation = await locked(tx, conversationId, actorId, written)
    if (conversation.members.some(m => m.agentId === agentId)) return unchanged(conversation.id)
    if (!(await tx.agent.findUnique({ where: { id: agentId }, select: { id: true } }))) throw new HttpError(409, MEMBER_REFUSALS.noSuchAgent)
    await tx.conversationMember.create({ data: { conversationId: conversation.id, agentId, role: 'MEMBER', addedById: actorId } })
    // A conversation of people only has no lead: the first agent added becomes it, and answers what is said from now on.
    await tx.conversation.updateMany({ where: { id: conversation.id, agentId: null }, data: { agentId } })
    await writeMembershipLine(tx, conversation.id, { change: 'added', byUserId: actorId, agentId }, written)
    return unchanged(conversation.id)
  }))
}

function target(conversation: Locked, memberId: unknown): MemberFact {
  const found = typeof memberId === 'string' ? conversation.members.find(m => m.id === memberId) : undefined
  if (!found) throw new HttpError(404, MEMBER_REFUSALS.notAMember)
  return found
}

/** Makes a member an admin, or an admin a member again: an admin's act; never an agent, never the last admin. */
export async function setRole(conversationId: unknown, actorId: string, memberId: unknown, role: MemberRole): Promise<MembershipChange> {
  if (role !== 'ADMIN' && role !== 'MEMBER') throw new HttpError(400, 'A role is admin or member. Nothing was changed.')
  const written = new WrittenLines()
  return sent(written, prisma.$transaction(async (tx) => {
    const conversation = await locked(tx, conversationId, actorId, written)
    const member = target(conversation, memberId)
    const refusal = roleChangeRefusal(conversation.members, actorId, member, role)
    if (refusal) throw new HttpError(refusal === MEMBER_REFUSALS.adminOnly ? 403 : 409, refusal)
    if (member.role !== role && member.personId !== null) {
      await tx.conversationMember.update({ where: { id: member.id }, data: { role } })
      await writeMembershipLine(tx, conversation.id, { change: role === 'ADMIN' ? 'made_admin' : 'made_member', byUserId: actorId, personId: member.personId }, written)
    }
    return unchanged(conversation.id)
  }))
}

/** How a person went, for its line: removed by someone, left themselves, or left the organisation. */
type Going = { change: 'removed' | 'left' | 'left_organisation'; byUserId: string | null }

/** What a person going changes, written with their row's deletion, each change with its line. */
async function depart(tx: Tx, conversation: Pick<Locked, 'id'>, departure: Departure, going: Going, written: WrittenLines | null): Promise<MembershipChange> {
  const personId = departure.leaves.personId!
  await tx.conversationMember.delete({ where: { id: departure.leaves.id } })
  await writeMembershipLine(tx, conversation.id, { ...going, personId }, written)
  if (departure.promote) {
    await tx.conversationMember.update({ where: { id: departure.promote.id }, data: { role: 'ADMIN' } })
    await writeMembershipLine(tx, conversation.id, { change: 'made_admin', byUserId: null, personId: departure.promote.personId! }, written)
  }
  if (departure.homePassesTo) {
    await tx.conversation.update({ where: { id: conversation.id }, data: { openedById: departure.homePassesTo } })
    await writeMembershipLine(tx, conversation.id, { change: 'home_passed', byUserId: null, personId, toPersonId: departure.homePassesTo }, written)
  }
  return {
    conversationId: conversation.id,
    affected: [departure.leaves.personId!],
    promotedPersonId: departure.promote?.personId ?? null,
    homePassedTo: departure.homePassesTo,
  }
}

const homeOwner = (conversation: Locked) => ({ spaceOf: conversation.home === 'PERSON' ? conversation.openedById : null })

/** Removes someone else: an admin's act. Removing an agent deletes its row, and when it led, the next agent leads. */
export async function removeMember(conversationId: unknown, actorId: string, memberId: unknown): Promise<MembershipChange> {
  const written = new WrittenLines()
  return sent(written, prisma.$transaction(async (tx) => {
    const conversation = await locked(tx, conversationId, actorId, written)
    const member = target(conversation, memberId)
    const refusal = removalRefusal(conversation.members, actorId, member)
    if (refusal) throw new HttpError(refusal === MEMBER_REFUSALS.adminOnly ? 403 : 409, refusal)
    if (member.personId === null) {
      await tx.conversationMember.delete({ where: { id: member.id } })
      // The lead removed: the longest-standing agent left leads, or none, and the conversation is of people only.
      const next = conversation.members.filter(m => m.agentId !== null && m.id !== member.id).sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0]
      await tx.conversation.updateMany({ where: { id: conversation.id, agentId: member.agentId }, data: { agentId: next?.agentId ?? null } })
      await writeMembershipLine(tx, conversation.id, { change: 'removed', byUserId: actorId, agentId: member.agentId! }, written)
      return unchanged(conversation.id)
    }
    const departure = departureOf(conversation.members, member.personId, homeOwner(conversation))!
    return depart(tx, conversation, departure, { change: 'removed', byUserId: actorId }, written)
  }))
}

/**
 * The person takes themselves out. The last person does not leave: a conversation with nobody in it is deleted, which
 * is its own act with its own confirmation (work/deleting.ts), so they are told to delete it instead.
 */
export async function leave(conversationId: unknown, personId: string): Promise<MembershipChange> {
  const written = new WrittenLines()
  return sent(written, prisma.$transaction(async (tx) => {
    const conversation = await locked(tx, conversationId, personId, written)
    const departure = departureOf(conversation.members, personId, homeOwner(conversation))!
    if (departure.lastPerson) throw new HttpError(409, MEMBER_REFUSALS.lastPerson)
    return depart(tx, conversation, departure, { change: 'left', byUserId: personId }, written)
  }))
}

/** One conversation's part of a person leaving every conversation, under its row lock; null when nothing changed. */
async function departFrom(tx: Tx, conversationId: string, personId: string, written: WrittenLines | null): Promise<MembershipChange | null> {
  await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
  const found = await tx.conversation.findUnique({
    where: { id: conversationId }, select: { id: true, home: true, openedById: true, status: true, members: { select: MEMBER_SELECT } },
  })
  const row = found && { ...found, members: found.members.map(memberFact) }
  const departure = row && departureOf(row.members, personId, homeOwner(row))
  if (!row || !departure || departure.lastPerson) return null
  return depart(tx, row, departure, { change: 'left_organisation', byUserId: null }, written)
}

/** The conversations a person has a member row in, in id order: the order their row locks are always taken in. */
async function conversationsOf(db: Tx | typeof prisma, personId: string): Promise<string[]> {
  const rows = await db.conversationMember.findMany({ where: { personId }, select: { conversationId: true }, orderBy: { conversationId: 'asc' } })
  return rows.map(r => r.conversationId)
}

/**
 * Takes a person out of every conversation they are in, as leaving the organisation does: each one's admin and space
 * home pass on as when they leave it. A conversation they are the last person in is left with its row for whoever
 * erases or closes that person's own conversations. Returns the conversations changed. Each conversation is its own
 * transaction; running it again changes nothing more.
 */
export async function removePersonEverywhere(personId: string): Promise<MembershipChange[]> {
  const changes: MembershipChange[] = []
  for (const conversationId of await conversationsOf(prisma, personId)) {
    const written = new WrittenLines()
    const change = await sent(written, prisma.$transaction(tx => departFrom(tx, conversationId, personId, written)))
    if (change) changes.push(change)
  }
  return changes
}

/** The same inside a transaction the caller holds, so the person's going and their leaving every conversation are one step. */
export async function removePersonEverywhereIn(tx: Tx, personId: string): Promise<MembershipChange[]> {
  const changes: MembershipChange[] = []
  for (const conversationId of await conversationsOf(tx, personId)) {
    // The caller's transaction commits later: its lines are read with the conversation, and sent with nothing.
    const change = await departFrom(tx, conversationId, personId, null)
    if (change) changes.push(change)
  }
  return changes
}
