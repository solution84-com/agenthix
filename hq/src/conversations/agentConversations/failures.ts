/**
 * Why an ask was not answered, as one of core's fixed reasons (`AGENT_ASK_FAILURES`), never the words of the site, the
 * provider or the other place: those are logged, not kept, and never given to the asking run or the card.
 *
 * - `AnswerNotStarted`: what hq itself knows when it does not start an answer (answeringWorker.ts); anything else
 *   thrown while starting one is `site_could_not_start`.
 * - `failureOfFrame`: an answering run's end, read only from its status and whether it ran out of resources.
 */
import type { AgentAskFailure, RunStatusEvent } from '@agenthix/core'

export class AnswerNotStarted extends Error {
  constructor(readonly reason: AgentAskFailure, message: string) {
    super(message)
    this.name = 'AnswerNotStarted'
  }
}

export function failureOfStart(err: unknown): AgentAskFailure {
  return err instanceof AnswerNotStarted ? err.reason : 'site_could_not_start'
}

export function failureOfFrame(e: Pick<RunStatusEvent, 'status' | 'resource'>): AgentAskFailure {
  if (e.status === 'CANCELLED') return 'stopped'
  if (e.status === 'FAILED' && e.resource) return 'out_of_resources'
  return 'run_failed'
}
