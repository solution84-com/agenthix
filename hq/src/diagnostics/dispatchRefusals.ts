/**
 * A run HQ refuses, or fails to prepare, before anything reaches a site becomes a recent error (logs and diagnostics
 * spec, Recent errors). `runFailures.ts` covers the other side: a run a site reports as failed.
 *
 * Only organisation admins read Recent errors. What is kept is what HQ itself says: a title and advice fixed here for
 * each kind of refusal, the agent, and for a task its project (shown only to an admin who may see it). The error's own
 * message is read to tell its kind and never kept, since it can carry a task's words, a person's name or a secret; for a
 * failure with no known kind only the error's class is kept. A chat run keeps nothing more than the agent (adr-0041).
 *
 * A run that waits is not a failure and is not recorded: held for a scheduled change, held for a member to read a
 * reworded task, or put back in the queue because its site did not answer (the site's own condition is recorded).
 */
import { HttpError } from 'wasp/server'
import { OnBehalfOfLostAccessError } from '../projects/taskOnBehalfOf'
import { NOTHING_STARTS_WHEN_CLOSED } from '../projects/closedProject'
import { RunPersonLostAccessError, TaskOwnerUnreadError, TaskRewordedError } from '../agents/taskExecutionReasons'
import { SessionClosedError } from '../sessions/closedSession'
import { SiteUnreachableError } from '../sites/siteUnreachable'
import { runFailureAdvice, type Advice } from './errorAdvice'
import { recordError } from './recordedErrors'

const HQ_LOGS = "HQ's logs say why."

const REFUSALS: Record<string, Advice> = {
  'refused-closed-project': {
    kind: 'refused-closed-project',
    title: 'A run was refused: its project is closed',
    advice: 'Nothing starts in a closed project. One of its admins reopens it, and the work can be started again.',
  },
  'refused-no-access': {
    kind: 'refused-no-access',
    title: 'A run was refused: the person it was for may not work there',
    advice: 'Check their role in the project. Starting work in it needs the Member or Admin role.',
  },
  'refused-lost-access': {
    kind: 'refused-lost-access',
    title: 'A task could not start: the person it is done for has lost access to its project',
    advice: 'Someone who works in the project chooses another owner for the task, and it can be run again.',
  },
  'refused-starter-lost-access': {
    kind: 'refused-starter-lost-access',
    title: 'A run was refused: the person who started it has lost access to the project',
    advice: 'Anyone who works in the project can run the task again.',
  },
  'refused-closed-conversation': {
    kind: 'refused-closed-conversation',
    title: 'A message was refused: its conversation is closed',
    advice: 'Nothing to fix: the person starts a new conversation.',
  },
  'not-started': {
    kind: 'not-started',
    title: 'HQ could not start a run',
    advice: HQ_LOGS,
  },
}

/** Errors that mean a run waits rather than fails; each is a state the person is told about where they are. */
const holds = new WeakSet<object>()
/** Errors from the call that hands the run to its site: the site was asked, so they are not a refusal by HQ. */
const fromSite = new WeakSet<object>()
/** An error thrown through two callers is one failure. */
const recorded = new WeakSet<object>()

export function markHeld<E extends Error>(err: E): E {
  holds.add(err)
  return err
}

/** Runs the call that hands a run to its site, marking what it throws as the site's side. */
export async function reachingSite<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (err) {
    if (err !== null && typeof err === 'object') fromSite.add(err)
    throw err
  }
}

function refusalOf(err: unknown): { advice: Advice; detail: string | null } | null {
  if (err instanceof TaskRewordedError || err instanceof TaskOwnerUnreadError) return null
  // It waits, whichever step before the run is handed over was the one to find its site away.
  if (err instanceof SiteUnreachableError && !err.revoked) return null
  if (err instanceof OnBehalfOfLostAccessError) return { advice: REFUSALS['refused-lost-access'], detail: null }
  if (err instanceof RunPersonLostAccessError) return { advice: REFUSALS['refused-starter-lost-access'], detail: null }
  if (err instanceof SessionClosedError) return { advice: REFUSALS['refused-closed-conversation'], detail: null }
  if (err instanceof HttpError && err.statusCode === 409 && err.message === NOTHING_STARTS_WHEN_CLOSED) {
    return { advice: REFUSALS['refused-closed-project'], detail: null }
  }
  if (err instanceof HttpError && err.statusCode === 403) return { advice: REFUSALS['refused-no-access'], detail: null }
  const known = runFailureAdvice(err instanceof Error ? err.message : '')
  if (known.kind !== 'other') return { advice: known, detail: null }
  const name = err instanceof Error ? err.name : typeof err
  return { advice: REFUSALS['not-started'], detail: err instanceof HttpError ? `${name} ${err.statusCode}` : name }
}

/**
 * Records one refused or failed run, once: `err` is the one thrown before the run was handed to its site. A chat run
 * gives no project; a task run gives its own.
 */
export async function recordRefusedRun(err: unknown, who: { agentId: string; projectId?: string | null }): Promise<void> {
  if (err !== null && typeof err === 'object' && (holds.has(err) || fromSite.has(err) || recorded.has(err))) return
  const refusal = refusalOf(err)
  if (!refusal) return
  if (err !== null && typeof err === 'object') recorded.add(err)
  await recordError({
    origin: 'run',
    subject: 'hq',
    advice: refusal.advice,
    detail: refusal.detail,
    agentId: who.agentId,
    projectId: who.projectId ?? null,
  })
}
