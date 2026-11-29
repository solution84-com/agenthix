/**
 * The places a running turn has read so far (adr-0206): its context's, then each tool's as it answers. Kept only
 * while the turn runs, in the process that runs it, so a record the turn writes through a tool of its own (a ledger
 * entry) carries what the turn had read when it wrote it. A turn nothing is noted for has no answer here, and its
 * caller labels the record as one whose places are not known.
 */
const reading = new Map<string, string[]>()

export function noteTurnPlaces(turnId: string, places: Iterable<string>): void {
  reading.set(turnId, [...new Set(places)].sort())
}

export function placesOfTurn(turnId: string): string[] | undefined {
  return reading.get(turnId)
}

export function forgetTurnPlaces(turnId: string): void {
  reading.delete(turnId)
}
