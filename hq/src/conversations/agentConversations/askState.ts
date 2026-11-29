/**
 * An ask's state as hq gives it (core's AGENT_ASK_STATES). The stored states of the held answer, removed with asks
 * across places, are still in the database's enum and may be on an ask made before: each reads as what became of it
 * for the asking run, failing closed. HELD and KEPT_OUT never gave their answer to the run (CANCELLED); LET_IN did,
 * by its person's choice (ANSWERED).
 */
import type { AgentAskState as StoredAskState } from '@prisma/client'
import type { AgentAskState } from '@agenthix/core'

export function askStateOf(stored: StoredAskState): AgentAskState {
  switch (stored) {
    case 'ASKED':
    case 'ANSWERED':
    case 'FAILED':
    case 'CANCELLED':
      return stored
    case 'LET_IN':
      return 'ANSWERED'
    default:
      return 'CANCELLED'
  }
}
