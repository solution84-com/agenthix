/**
 * Where hq puts each record it writes (adr-0206; the unit's collaboration spec, section 5: the one rule, at write):
 * the main conversation only if every person in the conversation can access every one of its source places now;
 * otherwise the channel of a place someone cannot access, opened here the first time it is needed. Nothing an agent
 * or a client says reaches this file: it decides from the record's label, which hq set, and from membership and
 * access as they stand.
 *
 * - It only ever moves a record **out of** the main conversation. A record its writer already put in a channel stays
 *   there; nothing is ever routed from a channel into the main conversation (that is a person's Share).
 * - A record sourced from several places not everyone can access goes to the channel of the first of them in order.
 *   Its label is unchanged, so at every read it still needs all of its places.
 * - Every read here is on the caller's own connection: an append holds the conversation's row lock, and must not
 *   wait for a second connection.
 * - Routing is not the check. Membership and access change after a record is written; every read filters again.
 *
 * In a task's conversation nothing is routed and no channel exists.
 */
import type { Prisma } from '@prisma/client'
import { entitledProjectsFilter } from '../../projects/membership'
import { routeRecord, type AccessByPerson } from '../members/rule'
import { taskProjectsFilter } from '../../projects/taskAccess'
import { parsePlace, projectPlace, tasksPlace, type PlaceKind } from '../sourcePlaces'

type Tx = Prisma.TransactionClient

/** What each person of the conversation can access of these places, now: the rule of `canAccessPlace`, on `tx`. */
export async function accessIn(tx: Pick<Tx, 'conversationMember' | 'project'>, conversationId: string, places: readonly string[]): Promise<AccessByPerson> {
  const members = await tx.conversationMember.findMany({ where: { conversationId, personId: { not: null } }, select: { personId: true } })
  const idsOf = (kind: PlaceKind) => [...new Set(places.flatMap(p => { const place = parsePlace(p); return place?.kind === kind ? [place.id] : [] }))]
  const projectIds = idsOf('project')
  const taskIds = idsOf('tasks')
  const access = new Map<string, Set<string>>()
  for (const { personId } of members) {
    if (!personId) continue
    const accessible = new Set<string>()
    for (const p of places) if (parsePlace(p)?.kind === 'person' && parsePlace(p)!.id === personId) accessible.add(p)
    if (projectIds.length > 0) {
      const rows = await tx.project.findMany({ where: { AND: [{ id: { in: projectIds } }, entitledProjectsFilter(personId)] }, select: { id: true } })
      for (const row of rows) accessible.add(projectPlace(row.id))
    }
    if (taskIds.length > 0) {
      const rows = await tx.project.findMany({ where: { AND: [{ id: { in: taskIds } }, taskProjectsFilter(personId)] }, select: { id: true } })
      for (const row of rows) accessible.add(tasksPlace(row.id))
    }
    access.set(personId, accessible)
  }
  return access
}

export interface Routed { channelId: string; place: string }

/** The channel a record with this label must go to, opened if it is not; null when it shows in the main conversation. */
export async function routeIn(tx: Pick<Tx, 'conversationMember' | 'project' | 'conversationChannel'>, conversationId: string, sourcePlaces: readonly string[]): Promise<Routed | null> {
  if (sourcePlaces.length === 0) return null
  const routing = routeRecord(sourcePlaces, await accessIn(tx, conversationId, sourcePlaces))
  if (routing.part === 'main') return null
  // A place that cannot be read as one has no channel: the record stays where it is, and its label hides it from everyone.
  // Nor do a project's tasks: they are no part to talk in, and the label hides the record from who can't see them.
  const place = routing.places.find(p => { const kind = parsePlace(p)?.kind; return kind === 'project' || kind === 'person' })
  if (!place) return null
  const channel = await tx.conversationChannel.upsert({
    where: { conversationId_place: { conversationId, place } }, create: { conversationId, place }, update: {}, select: { id: true },
  })
  return { channelId: channel.id, place }
}

/**
 * A person's own Private channel in this conversation, opened the first time they send a message to it (the *To:*
 * choice's *Only you*, parts.ts): the one channel opened for a person's word, and only ever their own.
 */
export async function openPrivateChannel(tx: Pick<Tx, 'conversationChannel'>, conversationId: string, userId: string): Promise<string> {
  const place = `person:${userId}`
  const channel = await tx.conversationChannel.upsert({
    where: { conversationId_place: { conversationId, place } }, create: { conversationId, place }, update: {}, select: { id: true },
  })
  return channel.id
}

/** The part a turn answers in, from the messages it took: null for the main conversation or a turn that took none. */
export async function partOfTurn(tx: Pick<Tx, 'conversationMessage'>, conversationId: string, turnId: string): Promise<string | null> {
  const input = await tx.conversationMessage.findFirst({
    where: { conversationId, turnId, role: { in: ['PERSON', 'PLATFORM'] } }, orderBy: { createdAt: 'asc' }, select: { channelId: true },
  })
  return input?.channelId ?? null
}
