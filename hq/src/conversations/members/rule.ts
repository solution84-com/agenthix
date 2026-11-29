/**
 * The one reading rule, as decisions (adr-0206, adr-0209; the unit's collaboration spec, sections 4, 5 and 12). No
 * database here: each function decides from facts its caller read, so the rule is one thing to read and to test.
 *
 * - **Who reads a conversation** that has members of its own: the people with a `ConversationMember` row, and
 *   nobody else, whatever their role in the organisation or a project.
 * - **Who reads a part of it**: the main conversation, its people; a place's channel, those of them who can access
 *   that place now.
 * - **Whether a viewer sees a record**: only if they can access every one of its source places, and, for a record of
 *   a channel, that channel's place. Checked at each read; the channel says where a record is drawn, never who may
 *   read it.
 * - **Whether a record shows in the main conversation**: only if every person in the conversation can access every
 *   one of its source places; a record with no source place always does.
 */
import { parsePlace } from '../sourcePlaces'

/** What the rule reads of a record: its source places, and the place of the channel it shows in (null for the main conversation). */
export interface RecordLabel {
  sourcePlaces: readonly string[]
  channelPlace?: string | null
}

/** Every place a viewer must be able to access to see the record. A value that is not a place is kept: it is never accessible. */
export function placesToSee(record: RecordLabel): string[] {
  const all = new Set<string>(record.sourcePlaces)
  if (record.channelPlace) all.add(record.channelPlace)
  return [...all]
}

/** Whether a viewer who can access exactly `accessible` sees the record. A place that cannot be read as one hides it. */
export function seesRecord(record: RecordLabel, accessible: ReadonlySet<string>): boolean {
  return placesToSee(record).every(place => parsePlace(place) !== null && accessible.has(place))
}

/** The places of `record` this viewer cannot access: empty when they see it. */
export function hiddenPlacesOf(record: RecordLabel, accessible: ReadonlySet<string>): string[] {
  return placesToSee(record).filter(place => parsePlace(place) === null || !accessible.has(place))
}

/** What each person in a conversation can access, of the places asked about. */
export type AccessByPerson = ReadonlyMap<string, ReadonlySet<string>>

/**
 * Where the one rule puts a record with these source places: the main conversation when it has none or every person
 * can access all of them; otherwise the channels of the places someone cannot access. A conversation with no people
 * shows nothing sourced from a place in its main part.
 */
export type Routing = { part: 'main' } | { part: 'channel'; places: string[] }

export function routeRecord(sourcePlaces: readonly string[], people: AccessByPerson): Routing {
  const places = [...new Set(sourcePlaces)]
  if (places.length === 0) return { part: 'main' }
  const notForAll = places.filter(place => {
    if (parsePlace(place) === null || people.size === 0) return true
    for (const accessible of people.values()) if (!accessible.has(place)) return true
    return false
  })
  return notForAll.length === 0 ? { part: 'main' } : { part: 'channel', places: notForAll.sort() }
}

export function showsInMain(sourcePlaces: readonly string[], people: AccessByPerson): boolean {
  return routeRecord(sourcePlaces, people).part === 'main'
}

/** The readers of a part: every person for the main conversation; for a channel, those who can access its place. */
export function readersOfPart(channelPlace: string | null, people: AccessByPerson): string[] {
  const readers: string[] = []
  for (const [personId, accessible] of people) {
    if (channelPlace === null || (parsePlace(channelPlace) !== null && accessible.has(channelPlace))) readers.push(personId)
  }
  return readers
}

/**
 * A part of a conversation as an agent's read is cut to it (the unit's collaboration safeguards, sections 1 and 3):
 * the main conversation (`channelId` null) or one channel, and what each of its readers can access now.
 */
export interface PartFacts {
  channelId: string | null
  /** The readers of the part: every person for the main conversation; for a channel, those who can access its place. */
  readers: AccessByPerson
}

/** What an agent's read knows of a record: its label, the part it is written in, and for a person's message its author. */
export interface AgentRecord {
  sourcePlaces: readonly string[]
  channelId: string | null
  role?: string | null
  authorId?: string | null
}

/** Whether every reader of the part can access every one of these places now. A part with no reader reads nothing. */
export function everyReaderAccesses(places: readonly string[], readers: AccessByPerson): boolean {
  if (readers.size === 0) return false
  for (const place of new Set(places)) {
    if (parsePlace(place) === null) return false
    for (const accessible of readers.values()) if (!accessible.has(place)) return false
  }
  return true
}

/**
 * Whether a turn, tool or summary built for `part` may be given the record (security rules 15 and 17):
 * - a record of a channel only to that channel's own part: never another channel's, never the main conversation's;
 * - any record only if every reader of the part can access every one of its source places now;
 * - in a channel's part, a person's message of the main conversation only if its author reads that channel, so
 *   nobody outside a place puts words before an agent acting in it.
 */
export function agentReads(record: AgentRecord, part: PartFacts): boolean {
  if (record.channelId !== null && record.channelId !== part.channelId) return false
  if (!everyReaderAccesses(record.sourcePlaces, part.readers)) return false
  if (part.channelId !== null && record.channelId === null && record.role === 'PERSON') {
    return !!record.authorId && part.readers.has(record.authorId)
  }
  return true
}
