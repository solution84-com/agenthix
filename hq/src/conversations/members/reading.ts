/**
 * The one reading rule against hq's records (adr-0206, adr-0209): who the people of a conversation are, who reads a
 * part of it, and what one viewer may see of its records. Every read hq makes of a conversation's records for a
 * person goes through `viewerFilter` (many records) or `maySeeRecord` (one); the decisions themselves are `rule.ts`.
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { entitledProjectsFilter } from '../../projects/membership'
import { taskProjectsFilter } from '../../projects/taskAccess'
import { personPlace, projectPlace, tasksPlace } from '../sourcePlaces'
import { accessibleAmong, canAccessPlace } from './placeAccess'
import { MEMBER_REFUSALS } from './roles'
import { readersOfPart, routeRecord, seesRecord, type AccessByPerson, type Routing } from './rule'

/** A record as a read hands it to the filter: its source places (or its one place), and the channel it shows in. */
export interface ReadRecord {
  sourcePlaces?: readonly string[] | null
  sourcePlace?: string | null
  channelId?: string | null
}

/** Prisma `where` fragments, shaped so each fits the model it narrows; spread into a `where` that has no `AND` of its own. */
export type PlacesWhere = { AND: Array<{ NOT: { sourcePlaces: { hasSome: string[] } } } | { OR: Array<{ channelId: null } | { channelId: { notIn: string[] } }> }> }
export type OnePlaceWhere = { AND: Array<{ OR: Array<{ sourcePlace: null } | { sourcePlace: { notIn: string[] } }> }> }

export interface ViewerFilter {
  /** The authority on every row a read returns. A place the filter did not know when it was made hides the record. */
  sees(record: ReadRecord): boolean
  /**
   * Narrows a query on a model with `sourcePlaces` and `channelId` to what the viewer sees, so pages and counts are
   * of visible rows; empty when nothing is hidden. It is a narrowing only: every returned row is still passed to `sees`.
   */
  where(): Partial<PlacesWhere>
  /** The same for a model with one `sourcePlace` (an attachment, a comment). */
  whereOnePlace(): Partial<OnePlaceWhere>
  /** The places used in the conversation that this viewer cannot access now. */
  readonly hiddenPlaces: readonly string[]
}

/** Every place a record of the conversation names, and each channel's place. */
export async function placesUsedIn(conversationId: string | readonly string[]): Promise<{ places: Set<string>; channels: Map<string, string> }> {
  const where = { conversationId: typeof conversationId === 'string' ? conversationId : { in: [...conversationId] } }
  const [messages, operations, segments, artefacts, attachments, comments, channels] = await Promise.all([
    prisma.conversationMessage.findMany({ where, distinct: ['sourcePlaces'], select: { sourcePlaces: true } }),
    prisma.operation.findMany({ where, distinct: ['sourcePlaces'], select: { sourcePlaces: true } }),
    prisma.conversationSegment.findMany({ where, distinct: ['sourcePlaces'], select: { sourcePlaces: true } }),
    prisma.conversationArtefact.findMany({ where, distinct: ['sourcePlaces'], select: { sourcePlaces: true } }),
    prisma.conversationAttachment.findMany({ where: { ...where, sourcePlace: { not: null } }, distinct: ['sourcePlace'], select: { sourcePlace: true } }),
    prisma.comment.findMany({ where: { ...where, sourcePlace: { not: null } }, distinct: ['sourcePlace'], select: { sourcePlace: true } }),
    prisma.conversationChannel.findMany({ where, select: { id: true, place: true } }),
  ])
  const places = new Set<string>()
  for (const row of [...messages, ...operations, ...segments, ...artefacts]) for (const place of row.sourcePlaces) places.add(place)
  for (const row of [...attachments, ...comments]) if (row.sourcePlace) places.add(row.sourcePlace)
  for (const channel of channels) places.add(channel.place)
  return { places, channels: new Map(channels.map(c => [c.id, c.place])) }
}

/** The filter over known facts: what the viewer can access of the places used, and each channel's place. */
export function filterFrom(used: ReadonlySet<string>, accessible: ReadonlySet<string>, channels: ReadonlyMap<string, string>): ViewerFilter {
  const hiddenPlaces = [...used].filter(place => !accessible.has(place)).sort()
  const hiddenChannels = [...channels].filter(([, place]) => !accessible.has(place)).map(([id]) => id)
  const notInHiddenChannel = hiddenChannels.length > 0 ? [{ OR: [{ channelId: null }, { channelId: { notIn: hiddenChannels } }] }] : []
  return {
    hiddenPlaces,
    sees(record) {
      const sourcePlaces = record.sourcePlaces ?? (record.sourcePlace ? [record.sourcePlace] : [])
      // A channel the filter does not know (opened since, or another conversation's) is never one the viewer reads.
      const channelPlace = record.channelId ? channels.get(record.channelId) ?? 'unknown:' : null
      return seesRecord({ sourcePlaces, channelPlace }, accessible)
    },
    where: () => {
      const and = [...(hiddenPlaces.length > 0 ? [{ NOT: { sourcePlaces: { hasSome: hiddenPlaces } } }] : []), ...notInHiddenChannel]
      return and.length > 0 ? { AND: and } : {}
    },
    whereOnePlace: () => (hiddenPlaces.length > 0 ? { AND: [{ OR: [{ sourcePlace: null }, { sourcePlace: { notIn: hiddenPlaces } }] }] } : {}),
  }
}

/**
 * What this viewer may see of the conversation's records, as things stand now. It does not decide whether they may
 * read the conversation at all: that is `requireConversationReader`, which every caller runs first.
 */
export async function viewerFilter(conversationId: string | readonly string[], userId: string): Promise<ViewerFilter> {
  if (typeof conversationId !== 'string' && conversationId.length === 0) return filterFrom(new Set(), new Set(), new Map())
  const { places, channels } = await placesUsedIn(conversationId)
  return filterFrom(places, await accessibleAmong(places, userId), channels)
}

/** Every place the person can access now: their own space, each project whose work they read, and the tasks of each whose tasks they see. For a query in SQL. */
export async function accessiblePlacesOf(userId: string): Promise<string[]> {
  const [projects, withTasks] = await Promise.all([
    prisma.project.findMany({ where: entitledProjectsFilter(userId), select: { id: true } }),
    prisma.project.findMany({ where: taskProjectsFilter(userId), select: { id: true } }),
  ])
  return [personPlace(userId), ...projects.map(p => projectPlace(p.id)), ...withTasks.map(p => tasksPlace(p.id))]
}

/**
 * The one rule as a SQL condition on a table aliased `alias` that has `sourcePlaces` and `channelId`: every source
 * place, and the channel's place, among those the viewer can access now.
 */
export async function visibleSql(alias: string, userId: string): Promise<Prisma.Sql> {
  const accessible = await accessiblePlacesOf(userId)
  const a = Prisma.raw(`"${alias.replace(/[^A-Za-z0-9_]/g, '')}"`)
  return Prisma.sql`AND ${a}."sourcePlaces" <@ ${accessible}::text[]
    AND (${a}."channelId" IS NULL OR ${a}."channelId" IN (SELECT ch.id FROM "ConversationChannel" ch WHERE ch.place = ANY(${accessible}::text[])))`
}

/** Whether this viewer may see one record of the conversation, now. */
export async function maySeeRecord(conversationId: string, record: ReadRecord, userId: string): Promise<boolean> {
  const sourcePlaces = record.sourcePlaces ?? (record.sourcePlace ? [record.sourcePlace] : [])
  let channelPlace: string | null = null
  if (record.channelId) {
    const channel = await prisma.conversationChannel.findUnique({ where: { id: record.channelId }, select: { place: true, conversationId: true } })
    channelPlace = channel && channel.conversationId === conversationId ? channel.place : 'unknown:'
  }
  const needed = [...sourcePlaces, ...(channelPlace ? [channelPlace] : [])]
  return seesRecord({ sourcePlaces, channelPlace }, await accessibleAmong(needed, userId))
}

/** The people of a conversation with members of its own: those with a member row, longest-standing first. */
export async function peopleIn(conversationId: string): Promise<string[]> {
  const rows = await prisma.conversationMember.findMany({
    where: { conversationId, personId: { not: null } }, select: { personId: true }, orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
  })
  return rows.map(r => r.personId!)
}

/**
 * Whether more than one person reads the conversation: a conversation with members of its own that has more than one
 * person in it. Where others read, no turn, tool or run is given anyone's personal memory (collaboration security
 * rules 8 and 19).
 */
export async function othersRead(conversationId: string): Promise<boolean> {
  return (await peopleIn(conversationId)).length > 1
}

/**
 * Whether this reader has the home's own authority: a member reads a conversation whose home they may not act in, so
 * anything done in the home's name for a reader (its speech, its places) asks this first. A person's own space is that
 * person's alone; a project's, whoever stands in it. In a task's conversation every reader has it: its readers are its
 * project's members.
 */
export async function actsInHome(conversation: { home: string; projectId: string | null; openedById: string }, userId: string): Promise<boolean> {
  if (conversation.home === 'TASK') return true
  if (conversation.home === 'PERSON') return conversation.openedById === userId
  return conversation.projectId !== null && (await canAccessPlace(projectPlace(conversation.projectId), userId))
}

/** Whether the person is in the conversation: has a member row of their own. */
export async function isPersonIn(conversationId: string, userId: string): Promise<boolean> {
  return (await prisma.conversationMember.findFirst({ where: { conversationId, personId: userId }, select: { id: true } })) !== null
}

/** Whether the person is an admin of the conversation. */
export async function isConversationAdmin(conversationId: string, userId: string): Promise<boolean> {
  return (await prisma.conversationMember.findFirst({ where: { conversationId, personId: userId, role: 'ADMIN' }, select: { id: true } })) !== null
}

/**
 * For what only an admin does to a conversation with members of its own (rename, settings, archive, delete): refuses
 * anyone else. For a task's conversation, which has no members of its own, it decides nothing.
 */
export async function requireConversationAdmin(conversation: { id: string; home: string }, userId: string): Promise<void> {
  if (conversation.home === 'TASK') return
  if (!(await isConversationAdmin(conversation.id, userId))) throw new HttpError(403, MEMBER_REFUSALS.adminOnly)
}

export const WORK_IS_SOMEONE_ELSES =
  "This work is for someone else in the conversation, so only they answer its requests or stop it. Nothing was changed."

/**
 * For answering a request of, or stopping, a conversation's work: in a conversation with members of its own, only the
 * person the work is for does either (nobody else directs a person's worker; collaboration security rule 9), and work
 * they may not see is answered as work that is not there.
 */
export async function requireOwnWork(conversation: { id: string; home: string }, operationId: string, userId: string): Promise<void> {
  if (conversation.home === 'TASK') return
  const row = await prisma.operation.findFirst({
    where: { id: operationId, conversationId: conversation.id }, select: { authorisedById: true, sourcePlaces: true, channelId: true },
  })
  if (!row || !(await maySeeRecord(conversation.id, row, userId))) throw new HttpError(404, 'That work is not in this conversation')
  if (row.authorisedById !== userId) throw new HttpError(403, WORK_IS_SOMEONE_ELSES)
}

/** What each of these people can access, of these places. */
export async function accessOf(people: readonly string[], places: Iterable<string>): Promise<AccessByPerson> {
  const wanted = [...new Set(places)]
  const access = new Map<string, Set<string>>()
  for (const personId of people) access.set(personId, await accessibleAmong(wanted, personId))
  return access
}

/**
 * Who reads this part of a conversation with members of its own: its people, and for a channel those of them who can
 * access its place now. A channel that is not this conversation's has no readers.
 */
export async function memberReadersOfPart(conversationId: string, channelId: string | null): Promise<string[]> {
  const people = await peopleIn(conversationId)
  if (!channelId) return people
  const channel = await prisma.conversationChannel.findUnique({ where: { id: channelId }, select: { place: true, conversationId: true } })
  if (!channel || channel.conversationId !== conversationId) return []
  return readersOfPart(channel.place, await accessOf(people, [channel.place]))
}

/** Where the one rule puts a record with these source places in this conversation, as its people's access stands now. */
export async function routeInConversation(conversationId: string, sourcePlaces: readonly string[]): Promise<Routing> {
  const people = await peopleIn(conversationId)
  return routeRecord(sourcePlaces, await accessOf(people, sourcePlaces))
}

export { canAccessPlace }
