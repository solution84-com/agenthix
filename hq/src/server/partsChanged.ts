/**
 * Tells a person at once that what they may read of their conversations may have changed (the unit's collaboration
 * safeguards, section 5): their access to a place, a project or a conversation was ended or granted. Without it, a
 * screen showing a part the person can no longer read keeps it until its next read.
 *
 * The event (`conversations:partsChanged`) goes to that person's own sockets and nowhere else, and carries the ids of
 * conversations only, each one the person already knows: every conversation they are in, and every conversation
 * whose room one of their sockets was just taken out of (a conversation they were removed from, or a task's thread
 * whose project they left). It is never narrowed to the conversations that used the place in question, since that
 * would tell them which conversations hold what another place hides. No place, no name and no count.
 *
 * Asked by `leaveRoomsNoLongerAllowed` (roomAccess.ts) for every change that may end access, and by each change that
 * grants it (`partsMayHaveChanged`). With nobody named (the sweep, a deleted task or project), only the people whose
 * sockets left a conversation's room are told, of exactly those rooms.
 */
import { prisma } from 'wasp/server'
import type { ConversationPartsChangedEvent } from '@agenthix/core'
import { emitToPerson, PERSON_EVENTS } from './personEvents'
import { Logger } from './utils/logger'

const logger = new Logger('partsChanged')

const CONVERSATION_ROOM = 'conversation:'

/** The conversation rooms each person's sockets left, from `revalidateSockets`'s `socketId room` pairs. */
export function conversationRoomsLeft(left: readonly string[], userOfSocket: ReadonlyMap<string, string>): Map<string, Set<string>> {
  const byPerson = new Map<string, Set<string>>()
  for (const entry of left) {
    const [socketId, room] = entry.split(' ', 2)
    const userId = socketId ? userOfSocket.get(socketId) : undefined
    if (!userId || !room?.startsWith(CONVERSATION_ROOM)) continue
    const id = room.slice(CONVERSATION_ROOM.length)
    if (id) byPerson.set(userId, (byPerson.get(userId) ?? new Set()).add(id))
  }
  return byPerson
}

/** The conversations each of these people is in, by their own member row. */
async function conversationsOf(people: readonly string[]): Promise<Map<string, Set<string>>> {
  const byPerson = new Map<string, Set<string>>(people.map(p => [p, new Set()]))
  if (people.length === 0) return byPerson
  const rows = await prisma.conversationMember.findMany({
    where: { personId: { in: [...people] } }, select: { personId: true, conversationId: true },
  })
  for (const row of rows) if (row.personId) byPerson.get(row.personId)?.add(row.conversationId)
  return byPerson
}

/**
 * Sends each named person, and each person whose sockets left a conversation's room, the conversations whose parts may
 * have changed for them. Someone with none is sent nothing.
 */
export async function tellPartsChanged(people: Iterable<string>, roomsLeft: ReadonlyMap<string, ReadonlySet<string>> = new Map()): Promise<void> {
  const named = [...new Set(people)]
  const ids = await conversationsOf(named)
  for (const [userId, rooms] of roomsLeft) {
    const mine = ids.get(userId) ?? new Set<string>()
    for (const id of rooms) mine.add(id)
    ids.set(userId, mine)
  }
  for (const [userId, conversationIds] of ids) {
    if (conversationIds.size === 0) continue
    const payload: ConversationPartsChangedEvent = { conversationIds: [...conversationIds].sort() }
    emitToPerson(userId, PERSON_EVENTS.conversationPartsChanged, payload)
  }
}

/**
 * For a change that grants access (someone joins or is added to a project): it ends nothing, so no room is left and
 * no work stops, but what the person may read of their conversations may have grown. Called after the change has
 * committed; never throws, as that change stands.
 */
export function partsMayHaveChanged(people: Iterable<string>): void {
  void tellPartsChanged(people).catch((err: unknown) => {
    logger.warn(`parts changed not sent: ${err instanceof Error ? err.message : String(err)}`)
  })
}
