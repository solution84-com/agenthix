import type { RunAct, RunActKind } from '@agenthix/core'

/** Who an act line names when the reads that name people do not hold them: as a message's author is named then. */
export const A_TEAMMATE = 'A teammate'

const ACTS: readonly RunActKind[] = ['stopped', 'approved', 'denied', 'steered']

/** A NOTICE's record of someone acting on someone else's run, when its body is one; null for any other notice. */
export function runActOf(body: unknown): RunAct | null {
  const act = (body as { runAct?: unknown } | null)?.runAct as Partial<RunAct> | undefined
  if (!act || typeof act !== 'object') return null
  if (!ACTS.includes(act.act as RunActKind) || typeof act.byUserId !== 'string' || typeof act.at !== 'string') return null
  const { what, ...rest } = act as RunAct
  return typeof what === 'string' ? { ...rest, what } : rest
}

/**
 * The line in words, the person named on screen (hq stores no name): "Sam stopped the run", "Sam steered" (their
 * message is just above it), "You approved the run's request" (or "… the request to fetch a web page" where hq gives
 * what), and for a conversation's worker someone else stopped, "Mia stopped this work".
 */
export function runActWords(act: Pick<RunAct, 'act' | 'operationId' | 'what'>, who: string): string {
  if (act.act === 'stopped') return act.operationId ? `${who} stopped this work` : `${who} stopped the run`
  if (act.act === 'steered') return `${who} steered`
  // What was approved, in the request card's own words, where hq gives it (since 1.9): "Sam approved the request to …".
  const what = act.what?.trim()
  return what ? `${who} ${act.act} the request to ${what}` : `${who} ${act.act} the run's request`
}

/**
 * How a person is named from their id: "You" for the viewer, their name where a read that checks access gave it,
 * "A teammate" once those reads are back without them, and null while they are still being read.
 */
export function personNamed(id: string, myId: string | null | undefined, names: ReadonlyMap<string, string> | null): string | null {
  if (myId && id === myId) return 'You'
  if (!names) return null
  return names.get(id) ?? A_TEAMMATE
}
