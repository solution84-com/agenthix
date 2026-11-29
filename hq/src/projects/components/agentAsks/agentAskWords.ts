/**
 * The words of an agent's asks on its task (the unit's agent conversations spec), apart from React. Everyone reads
 * hq's own `line`, which names the asked agent's project only for a viewer who can access it; the run's person reads
 * why an ask failed. No word of the question or the answer is here.
 */
import type { AgentAskCard } from '@agenthix/core'

import { WAITING_FOR_ANSWER_REASON } from '@agenthix/ui/tasks'

/**
 * The reason a task waits while its run's asks are open, as hq writes it (`WAITING_FOR_ANSWER_REASON`, server side in
 * `agents/taskExecutionReasons.ts`; a test holds the two equal). The task's state words read it as Waiting (ui).
 */
export { WAITING_FOR_ANSWER_REASON }

export function waitsForAnswer(task: { runState: string; runStateReason: string | null }): boolean {
  return task.runState === 'RUN_BLOCKED' && task.runStateReason === WAITING_FOR_ANSWER_REASON
}

export const isOpenAsk = (card: Pick<AgentAskCard, 'state'>): boolean => card.state === 'ASKED'

/** The person's failed ask: the reason is hq's own sentence (`failure.text`), never rebuilt here. */
export function failedTitle(card: Pick<AgentAskCard, 'askedAgent'>): string {
  return `${card.askedAgent} did not answer`
}

export const OPEN_CONVERSATION = 'Open the agent conversation'
export const WAITING_NO_CARDS = 'Waiting for an answer from another agent. The run carries on once it has one.'
