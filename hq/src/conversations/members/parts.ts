/**
 * What an agent may be given of a conversation (adr-0206; the unit's collaboration spec, section 6, and safeguards,
 * sections 1 and 3): every turn, tool and summary is built for one part, the main conversation or one channel, and
 * reads through that part's filter. The decision itself is `agentReads` (rule.ts); this file reads the facts it
 * decides from, as they stand now.
 *
 * In a task's conversation (whose readers are its project's members and which this design leaves as it is), an agent
 * reads the whole conversation (`WHOLE`).
 */
import { prisma } from 'wasp/server'
import { accessOf, peopleIn, placesUsedIn } from './reading'
import { placesEveryoneAccesses } from '../tools/partReach'
import { agentReads, everyReaderAccesses, readersOfPart, type AccessByPerson, type AgentRecord } from './rule'

export interface PartFilter {
  /** No filtering: a task's conversation. */
  readonly all: boolean
  readonly channelId: string | null
  /** The people who read the part now. */
  readonly readers: readonly string[]
  /** Whether a record may be given to an agent answering in this part. A place the filter did not know hides it. */
  sees(record: AgentRecord): boolean
  /** The same for places a tool has just read, which the filter may not have known: asked of each reader now. */
  seesPlaces(places: readonly string[]): Promise<boolean>
  /**
   * Every place each reader of the part can access now: where a tool call from a turn in the part may reach
   * (tools/partReach.ts). Absent, the part reaches no place.
   */
  reach?(): Promise<ReadonlySet<string>>
}

export const WHOLE: PartFilter = { all: true, channelId: null, readers: [], sees: () => true, seesPlaces: async () => true }

/** The filter over known facts: each reader's access among the places the conversation uses. */
export function partFilterFrom(
  channelId: string | null,
  readers: AccessByPerson,
  ask: (places: readonly string[]) => Promise<AccessByPerson> = async () => new Map(),
  reach?: (readers: readonly string[]) => Promise<ReadonlySet<string>>,
): PartFilter {
  const part = { channelId, readers }
  return {
    ...(reach && { reach: () => reach([...readers.keys()]) }),
    all: false,
    channelId,
    readers: [...readers.keys()],
    sees: record => agentReads(record, part),
    async seesPlaces(places) {
      if (places.length === 0) return readers.size > 0
      return everyReaderAccesses(places, await ask(places))
    },
  }
}

/** A part nobody reads: a channel that is gone or is another conversation's. */
const NOBODY = partFilterFrom(null, new Map())

/**
 * The filter for one part of a conversation, as membership and access stand now. `channelId` null is the main
 * conversation. Made once for a read and never kept across turns: access is asked again each time.
 */
export async function partFilter(conversation: { id: string; home: string }, channelId: string | null = null): Promise<PartFilter> {
  if (conversation.home === 'TASK') return WHOLE
  const [people, used] = await Promise.all([peopleIn(conversation.id), placesUsedIn(conversation.id)])
  let channelPlace: string | null = null
  if (channelId !== null) {
    channelPlace = used.channels.get(channelId) ?? null
    if (channelPlace === null) return { ...NOBODY, channelId }
  }
  const access = await accessOf(people, used.places)
  const readers = new Map(readersOfPart(channelPlace, access).map(id => [id, access.get(id)!] as const))
  return partFilterFrom(channelId, readers, places => accessOf([...readers.keys()], places), placesEveryoneAccesses)
}

/** The same, for a caller that has only the conversation's id. A conversation that is gone is read by nobody. */
export async function partFilterOf(conversationId: string, channelId: string | null = null): Promise<PartFilter> {
  const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { id: true, home: true } })
  return row ? partFilter(row, channelId) : { ...NOBODY, channelId }
}

/** Whether more than one person reads the part: where that is so, no approval or memory tool is offered (rule 18). */
export function othersReadPart(part: PartFilter): boolean {
  return !part.all && part.readers.length > 1
}

/**
 * The people who read what a worker in `place` reads and writes in this conversation: its members who can access
 * that place now. Null where nothing is cut (a task's conversation), so nothing is recorded or compared.
 */
export async function workerPartReaders(conversationId: string, place: string): Promise<string[] | null> {
  const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { home: true } })
  if (!row || row.home === 'TASK') return null
  const people = await peopleIn(conversationId)
  return readersOfPart(place, await accessOf(people, [place])).sort()
}

/**
 * Whether a standing worker's part has gained a reader since its session began (adr-0206: its harness session keeps
 * what it read, so it then starts a fresh one). `then` is who read it when the session began, as recorded with it;
 * a session that recorded nobody began before readers were recorded, and is taken as one person's own.
 */
export function partGainedReader(then: readonly string[] | null, now: readonly string[]): boolean {
  if (then === null) return now.length > 1
  return now.some(reader => !then.includes(reader))
}
