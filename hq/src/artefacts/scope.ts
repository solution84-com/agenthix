/**
 * The rules every artefact tool call and every person's act is held to, as pure functions over the record, so each is
 * tested on its own (artefacts spec section 4 and security rules 2 and 14; collaboration safeguards section 1; R3).
 *
 * - **A worker reaches** the artefacts of its own channel and, of the main conversation, those with no source place
 *   or only its own place's. It **writes** (show, delete) only in its own channel, and only an artefact with a source
 *   place: one with none is a Share snapshot, a person's act, which an agent reads and copies but never changes.
 * - **A copy stays in its source place.** An agent copies only into its own place, and only when every source place
 *   of the artefact is that place (or it has none); a person only into the artefact's one source place, or into any
 *   place they may write when it has none. An artefact made from several places is copied nowhere: it is shared first.
 */
import type { PlaceValue } from '../conversations/sourcePlaces'

/** What a calling worker is, as hq found it from the run's verified capability and its own records. */
export type ArtefactWorker = {
  conversationId: string
  /** The worker's own part: its place's channel, or null for the main conversation. */
  channelId: string | null
  /** The place its run works in. */
  place: PlaceValue
}

export type ArtefactScopeRow = {
  conversationId: string
  channelId: string | null
  sourcePlaces: readonly string[]
}

export function workerReaches(worker: ArtefactWorker, a: ArtefactScopeRow): boolean {
  if (a.conversationId !== worker.conversationId) return false
  if (a.channelId !== null) return a.channelId === worker.channelId
  return a.sourcePlaces.every(p => p === worker.place)
}

export function workerWrites(worker: ArtefactWorker, a: ArtefactScopeRow): boolean {
  return workerReaches(worker, a) && a.channelId === worker.channelId && !isShareSnapshot(a)
}

/** Only Share makes an artefact with no source place: an agent's always has the place its run works in. */
export function isShareSnapshot(a: Pick<ArtefactScopeRow, 'sourcePlaces'>): boolean {
  return a.sourcePlaces.length === 0
}

/** The places an artefact's copies may go to: its one source place; any (null) when it has none; none when several. */
export function copyPlacesOf(a: Pick<ArtefactScopeRow, 'sourcePlaces'>): { any: true } | { only: string } | { none: readonly string[] } {
  const places = [...new Set(a.sourcePlaces)]
  if (places.length === 0) return { any: true }
  if (places.length === 1) return { only: places[0] }
  return { none: places }
}

export function agentMayCopy(worker: ArtefactWorker, a: ArtefactScopeRow): boolean {
  const allowed = copyPlacesOf(a)
  return 'any' in allowed || ('only' in allowed && allowed.only === worker.place)
}

/**
 * Whether a person may copy into `target`, a place they may write (the caller checked that): R3's rule for Copy to….
 */
export function personMayCopyInto(target: PlaceValue, a: Pick<ArtefactScopeRow, 'sourcePlaces'>): boolean {
  const allowed = copyPlacesOf(a)
  return 'any' in allowed || ('only' in allowed && allowed.only === target)
}
