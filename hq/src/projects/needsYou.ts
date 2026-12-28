/**
 * "Needs you" on the server: the rule the Tasks tool counts with
 * (`needsPerson` in @agenthix/ui, and `waitsForAgent` in pages/toolTaskRows),
 * for the board and timeline reads, which cannot import the browser's
 * component library. needsYou.test.ts holds the two to the same answer.
 *
 * A task held because its person lost access needs the reader only when
 * `mayChooseOwner`: they work in its project (and it isn't closed), and
 * the list is that project's own (core's `needsPersonReason`).
 */
import { LOST_ACCESS_REASON, NO_AGENT_REASON } from '../agents/taskExecutionReasons'

export type NeedsYouFields = { state: string; runState: string; runStateReason: string | null; assignedAgentId: string | null }

/** Held because the person it is for lost access: those who work in its project choose its next owner. */
export const heldForAccess = (t: { runState: string | null; runStateReason: string | null }): boolean =>
  t.runState === 'RUN_BLOCKED' && t.runStateReason === LOST_ACCESS_REASON

export function needsYou(t: NeedsYouFields, mayChooseOwner = false): boolean {
  if (t.runState === 'RUN_BLOCKED') return !heldForAccess(t) || mayChooseOwner
  if (t.state === 'DONE') return false
  if (t.runState === 'RUN_FAILED') return true
  if (t.assignedAgentId) return false
  return t.runState === 'RUN_QUEUED'
    || (t.runState === 'RUN_NONE' && t.runStateReason === NO_AGENT_REASON)
}

export const NEEDS_YOU_SELECT = { state: true, runState: true, runStateReason: true, assignedAgentId: true } as const
