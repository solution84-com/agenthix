/**
 * The places a conversation has already used (adr-0207; the unit's collaboration spec, section 6 and *Records and
 * migrations*). A conversation keeps no list of places it may reach: the act that brings
 * a place in is a person asking for work there, admitted for that person alone (work/boundaries.ts). What stays is
 * history: the places its records came from, its channels' places, and the places a person added with *Add place…*
 * before, carried forward from the deprecated `ConversationPlace` rows, which are only read from then on.
 *
 * History is never authority. Each use asks, for the person a turn acts for, which of these they can open now, and a
 * turn's reach is cut to its part on top (memory/leadKnowledgeTools.ts `reachInPart`).
 */
import { prisma } from 'wasp/server'
import { placesUsedIn } from './members/reading'
import { mayOpenPlace, samePlace, type Place } from './places'
import { parsePlace, personPlace, projectPlace, unionPlaces, type PlaceValue } from './sourcePlaces'

/**
 * Whether places are asked for in this conversation rather than held: in every conversation but a task's, which is
 * left as it is (the unit's collaboration spec, section 1), so it keeps reaching its task's project alone, whatever
 * its asker could reach elsewhere.
 */
export async function placesAreAskedIn(conversationId: string): Promise<boolean> {
  const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { home: true } })
  return row !== null && row.home !== 'TASK'
}

export const asConversationPlace = (value: string): Place | null => {
  const place = parsePlace(value)
  if (!place) return null
  switch (place.kind) {
    case 'person': return { type: 'user', id: place.id }
    case 'project': return { type: 'project', id: place.id }
    // No work runs in a project's tasks, and no knowledge is kept in them.
    case 'tasks': return null
  }
}

export const asPlaceValue = (place: Place): PlaceValue => (place.type === 'user' ? personPlace(place.id) : projectPlace(place.id))

export interface PlacesUsedDeps {
  /** Every place the conversation's records and channels name. */
  recorded(conversationId: string): Promise<Iterable<string>>
  /** The places a person added before (`ConversationPlace`), as they are stored; never re-checked or removed here. */
  added(conversationId: string): Promise<PlaceValue[]>
  mayOpen(personId: string, place: Place): Promise<boolean>
}

/** The deprecated rows, read as they stand: a row naming nothing is left out. */
async function addedRows(conversationId: string): Promise<PlaceValue[]> {
  const rows = await prisma.conversationPlace.findMany({
    where: { conversationId }, orderBy: { addedAt: 'asc' }, select: { placeKind: true, projectId: true, userId: true },
  })
  return rows.flatMap(r => {
    if (r.placeKind === 'PROJECT' && r.projectId) return [projectPlace(r.projectId)]
    if (r.placeKind === 'USER' && r.userId) return [personPlace(r.userId)]
    return []
  })
}

const liveDeps: PlacesUsedDeps = {
  recorded: async conversationId => (await placesUsedIn(conversationId)).places,
  added: addedRows,
  mayOpen: mayOpenPlace,
}

/** Every place the conversation has used, each once: its records', its channels' and those added before. */
export async function placesAlreadyUsed(conversationId: string, deps: PlacesUsedDeps = liveDeps): Promise<PlaceValue[]> {
  const [recorded, added] = await Promise.all([deps.recorded(conversationId), deps.added(conversationId)])
  return unionPlaces(recorded, added)
}

/**
 * Of the places the conversation has used, those this person can open now, other than `own`: a person's own space
 * only if it is theirs. Oldest added first is not kept: the order is the places' own.
 */
export async function placesAlreadyUsedBy(conversationId: string, personId: string, own: Place | null, deps: PlacesUsedDeps = liveDeps): Promise<Place[]> {
  const used = (await placesAlreadyUsed(conversationId, deps)).map(asConversationPlace).filter((p): p is Place => p !== null)
  const others = used.filter(p => !own || !samePlace(p, own))
  const open = await Promise.all(others.map(p => deps.mayOpen(personId, p)))
  return others.filter((_, i) => open[i])
}

/**
 * The places a turn's knowledge reaches besides its own (server/controlplane/knowledgeReach.ts): the places the
 * conversation has already used that the person the turn acts for can open now. A task's thread has none.
 */
export async function placesBesidesOwn(turn: { conversationId: string; home: string; actingUserId: string | null; readerUserId?: string | null }): Promise<Place[]> {
  if (turn.home === 'TASK') return []
  const person = turn.actingUserId ?? turn.readerUserId ?? null
  return person ? placesAlreadyUsedBy(turn.conversationId, person, null) : []
}
