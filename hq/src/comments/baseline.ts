/**
 * What a run was given, for the move check (the unit's comments spec, *the agent's side*, section 3, check 3): when a
 * run is given a comment (`comments_list`), hq records the file's fingerprint as its holder gave it then, for that run;
 * when a run publishes an artefact (`artefact_show`), hq records that too. A move is accepted only when the file's
 * fingerprint now differs from the one recorded for this run, so a file someone else changed before the run does not
 * count, and an artefact only when this run published it.
 *
 * Kept in hq's memory, for the life of a run at most a day: after hq restarts, a run lists the comments again before
 * it can move one, and a move with no record is refused, never let through.
 */
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ENTRIES = 20_000

type Given = { fingerprint: string | null; at: number }

const given = new Map<string, Given>()
const shown = new Map<string, number>()

function trim(map: Map<string, unknown>, now: number, atOf: (v: unknown) => number): void {
  for (const [k, v] of map) {
    if (map.size <= MAX_ENTRIES && now - atOf(v) < DAY_MS) break
    map.delete(k)
  }
}

/**
 * The first time a run is given a comment is its baseline: listing again later in the run (after its own change)
 * keeps it. `replace` sets it anew, after this run's own move.
 */
export function noteGiven(runId: string, commentId: string, fingerprint: string | null, now = Date.now(), replace = false): void {
  const key = `${runId}|${commentId}`
  const held = given.get(key)
  if (!replace && held && now - held.at < DAY_MS) return
  given.delete(key)
  given.set(key, { fingerprint, at: now })
  trim(given, now, v => (v as Given).at)
}

/** The fingerprint the run was given the comment at; undefined when it was never given it (or hq has restarted). */
export function givenTo(runId: string, commentId: string, now = Date.now()): string | null | undefined {
  const entry = given.get(`${runId}|${commentId}`)
  if (!entry || now - entry.at >= DAY_MS) return undefined
  return entry.fingerprint
}

export function noteShown(runId: string, artefactId: string, now = Date.now()): void {
  const key = `${runId}|${artefactId}`
  shown.delete(key)
  shown.set(key, now)
  trim(shown, now, v => v as number)
}

export function shownBy(runId: string, artefactId: string, now = Date.now()): boolean {
  const at = shown.get(`${runId}|${artefactId}`)
  return at !== undefined && now - at < DAY_MS
}

/** For tests: forget everything. */
export function forgetBaselines(): void {
  given.clear()
  shown.clear()
}
