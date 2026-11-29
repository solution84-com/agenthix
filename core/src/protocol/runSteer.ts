/**
 * `run.steer` (site protocol 1.4): a person's message into a task's run that is going (collaboration, someone else's
 * run). The site hands it to the run's harness, which reads it once the tool calls running now finish, in the same
 * run; a run that ends before it takes another step answers that message as its next turn, still in the same run.
 *
 * Only a task's run on the Claude harness takes one. A conversation's worker never does, whoever sends it, and an
 * OpenCode run does not (its 1.x server does not reliably deliver a message to a busy session). hq decides who may
 * steer; the site checks only that the run is a task's, going here now, on a harness that takes it.
 *
 * Sent twice with the same `steerId`, it is delivered once and answered the same way.
 */
export const RUN_STEER_METHOD = 'run.steer'

/** The longest steer taken, as a conversation message (`MESSAGE_MAX_CHARS`). */
export const STEER_MAX_CHARS = 32_000

/**
 * `steerId`: hq's id for this steer (a UUID), which makes the call safe to repeat. `byUserId`: hq's id of the person
 * who sent it, for the site's log (hq records the steer under them). No name is sent: the harness's session keeps
 * what it is given, and a stored record holds no person's name.
 */
export type RunSteerParams = { runId: string; steerId: string; text: string; byUserId: string }

/**
 * Why a steer was not delivered: `ended`, the run is not going on this site (it ended, or never started here);
 * `starting`, it is going but its harness is not working yet, so the same steer may be sent again in a moment;
 * `harness`, its harness takes no message while it works; `notTask`, it is not a task's run.
 */
export type RunSteerRefusal = 'ended' | 'starting' | 'harness' | 'notTask'

export type RunSteerResult = { delivered: true } | { delivered: false; reason: RunSteerRefusal }
