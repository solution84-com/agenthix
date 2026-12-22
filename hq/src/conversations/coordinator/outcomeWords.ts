/** What a turn (turn.ts) tells of how something went: the lead, a tool call's outcome; the person, a failure. */
import { ModelCallError, type ToolCallOutcome } from '../contract'
import { ControlPlaneError } from '../../server/controlplane/types'

/** What the lead is told a call gave: the result itself, or the call's state in the contract's words. */
export function forModel(outcome: ToolCallOutcome): unknown {
  switch (outcome.status) {
    case 'done': return outcome.result
    case 'accepted': return { operationId: outcome.operationId, status: 'accepted' }
    case 'waitingApproval': return { operationId: outcome.operationId, status: 'waitingApproval' }
    case 'refused': return { status: 'refused', reason: outcome.reason }
  }
}

/** A failure a person should read as it is; anything else is logged and told in general words. */
export function reasonOf(err: unknown): string | null {
  if (err instanceof ModelCallError) return err.reasonForPerson
  if (err instanceof ControlPlaneError) return err.message
  return null
}
