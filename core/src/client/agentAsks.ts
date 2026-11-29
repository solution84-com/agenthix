/**
 * An agent's ask on its task (since 1.9; the unit's agent conversations spec): the card each ask of a task's runs
 * shows on the task, and why an ask was not answered. An agent asks only agents in its run's own project; the card
 * carries no word of the question or the answer, and names the project only for a viewer who can access it.
 *
 * Why an ask was not answered is one of a fixed set of reasons, never the other place's content, a secret or a
 * provider's own message: hq keeps the reason on the ask, gives it on the card to the run's person, and tells the
 * woken run the same words.
 */

/** ASKED: the asked agent is answering. ANSWERED: its answer went back. FAILED: no answer came. CANCELLED: the task stopped waiting, or the answer was not given to the run. */
export const AGENT_ASK_STATES = ['ASKED', 'ANSWERED', 'FAILED', 'CANCELLED'] as const
export type AgentAskState = (typeof AGENT_ASK_STATES)[number]

/**
 * - `no_model`: no working model serves the asked agent in its project;
 * - `site_too_old`: the project's Execution Site cannot hold an answering run (older than site protocol 1.4);
 * - `site_paused`: the site is paused for a scheduled change;
 * - `site_could_not_start`: the answer could not be started on the site;
 * - `stopped`: the answering run was stopped;
 * - `out_of_resources`: the answering run ran out of memory, disk or processes;
 * - `run_failed`: the answering run failed, for any other reason.
 */
export const AGENT_ASK_FAILURES = [
  'no_model', 'site_too_old', 'site_paused', 'site_could_not_start', 'stopped', 'out_of_resources', 'run_failed',
] as const
export type AgentAskFailure = (typeof AGENT_ASK_FAILURES)[number]

/** A stored reason read back; one this version does not know reads as `run_failed`. */
export function agentAskFailureOf(stored: string | null | undefined): AgentAskFailure | null {
  if (stored === null || stored === undefined) return null
  return (AGENT_ASK_FAILURES as readonly string[]).includes(stored) ? (stored as AgentAskFailure) : 'run_failed'
}

/** The reason in words, naming only the asked agent: never its project, so the words are safe wherever the card is. */
export function agentAskFailureText(reason: AgentAskFailure, asked: string): string {
  switch (reason) {
    case 'no_model':
      return `${asked}'s project has no working model for ${asked} to answer with. An organisation admin can set one up under Manage organisation › AI.`
    case 'site_too_old':
      return `The Execution Site of ${asked}'s project is too old to answer another agent. An organisation admin can upgrade it.`
    case 'site_paused':
      return `The Execution Site of ${asked}'s project is paused for a scheduled change, so ${asked} could not answer now.`
    case 'site_could_not_start':
      return `The Execution Site of ${asked}'s project could not start ${asked}'s answer.`
    case 'stopped':
      return `${asked}'s answer was stopped before it was given.`
    case 'out_of_resources':
      return `${asked}'s answer ran out of memory, disk or processes before it was given.`
    case 'run_failed':
      return `${asked}'s answer failed before it was given.`
  }
}

export type GetAgentAskCardsArgs = { taskId: string }

/** One ask's card on its task. `place` is the asked agent's project only for a viewer who can access it. No word of the question or the answer. */
export type AgentAskCard = {
  id: string
  state: AgentAskState
  askingAgent: string
  askedAgent: string
  person: string
  place: string | null
  line: string
  /**
   * Why the ask was not answered, for the run's person while they can access the asked project; null for anyone
   * else, and for an ask that was answered or is still open.
   */
  failure: { reason: AgentAskFailure; text: string } | null
  /** The agent conversation, for a viewer who is in it; null for anyone else. */
  conversationId: string | null
  askedAt: string
}
