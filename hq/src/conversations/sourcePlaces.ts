/**
 * A record's source places (adr-0206; the unit's collaboration records): the places its content came from, a
 * project or a person's own space, written as one text value each — `project:<id>` or `person:<id>`. This file is
 * the one that makes and reads those values; the organisation's own knowledge place is never one.
 *
 * hq sets them on every content record of a conversation (store/messages.ts, store/operations.ts,
 * long/compactor.ts), never from an agent or a client: the home, its part's place, or for work the place its
 * operation was admitted in.
 */
import type { ConversationHome } from '@prisma/client'

export type PlaceKind = 'project' | 'person'
export interface Place { kind: PlaceKind; id: string }

/** One place as its stored value. */
export type PlaceValue = `${PlaceKind}:${string}`

export function placeValue(place: Place): PlaceValue {
  if (!place.id) throw new Error('A place needs an id')
  return `${place.kind}:${place.id}`
}

export const projectPlace = (projectId: string): PlaceValue => placeValue({ kind: 'project', id: projectId })
export const personPlace = (userId: string): PlaceValue => placeValue({ kind: 'person', id: userId })

/** A stored value read back; null for anything that is not one. */
export function parsePlace(value: string): Place | null {
  const at = value.indexOf(':')
  if (at <= 0 || at === value.length - 1) return null
  const kind = value.slice(0, at)
  if (kind !== 'project' && kind !== 'person') return null
  return { kind, id: value.slice(at + 1) }
}

/** The places, each once, in a stable order: what a record stores. */
export function unionPlaces(...sets: ReadonlyArray<Iterable<string> | null | undefined>): PlaceValue[] {
  const all = new Set<PlaceValue>()
  for (const set of sets) {
    for (const value of set ?? []) {
      const place = parsePlace(value)
      if (place) all.add(placeValue(place))
    }
  }
  return [...all].sort()
}

/** What a conversation's home is, as its row holds it. */
export interface HomeFacts { home: ConversationHome; projectId: string | null; openedById: string }

/** The conversation's home as a place: its project (a task's, for a task's thread), or its opener's own space. */
export function homePlace(conversation: HomeFacts): PlaceValue {
  if (conversation.home === 'PERSON') return personPlace(conversation.openedById)
  if (!conversation.projectId) throw new Error(`A ${conversation.home} conversation has no project`)
  return projectPlace(conversation.projectId)
}

/** An operation's boundary as a place: `user` is a person's own space. Null when it names none. */
export function boundaryPlace(boundaryType: string | null | undefined, boundaryId: string | null | undefined): PlaceValue | null {
  if (!boundaryId) return null
  if (boundaryType === 'project') return projectPlace(boundaryId)
  if (boundaryType === 'user') return personPlace(boundaryId)
  return null
}

/** The places deleting them takes the records of, as a stored-value set. */
export function placeValues(places: ReadonlyArray<{ type: 'project' | 'user'; id: string }>): PlaceValue[] {
  return unionPlaces(places.map(p => (p.type === 'project' ? projectPlace(p.id) : personPlace(p.id))))
}
