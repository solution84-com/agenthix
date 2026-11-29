/**
 * `run.steer` on this site (core's runSteer.ts): a person's message into a task's run that is going here now, handed
 * to its `claude` process (claude/claudeSteer.ts). hq records it, under its sender, in the task's conversation. It is
 * not written to the run's transcript as a USER line: a task's transcript has none, and readers take a USER line as
 * the message a run answers (`latestFailure`'s Try again would send a steer again as a new message).
 *
 * The site's own checks, whatever hq decided: a task's run only, never a conversation's reply or worker; the Claude
 * harness only; and a run this process is running now. A steer delivered once is answered the same when sent again.
 */
import type { RunSteerParams, RunSteerResult } from '@agenthix/core'
import { prisma } from '#db'
import { claudeProcessFor } from './claude/claudeProcesses'
import { CLAUDE_SDK_RUNTIME } from './types'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('RunSteer')

/** Steers already delivered, by id, so a repeat is not pushed twice. Bounded: hq repeats a call within seconds. */
const delivered = new Set<string>()
const DELIVERED_KEPT = 1000

export interface RunSteerDeps {
  /** Whether this site process is running the run now (AgentEngine's own record). */
  goingHere(runId: string): boolean
  processFor: typeof claudeProcessFor
}

export async function steerRun(params: RunSteerParams, deps: RunSteerDeps): Promise<RunSteerResult> {
  if (delivered.has(params.steerId)) return { delivered: true }
  const run = await prisma.agentRun.findUnique({
    where: { id: params.runId },
    select: { status: true, taskId: true, sessionId: true, session: { select: { runtime: true, sessionType: true } } },
  })
  if (!run) return { delivered: false, reason: 'ended' }
  if (!run.taskId || run.session.sessionType === 'chat') return { delivered: false, reason: 'notTask' }
  if ((run.session.runtime ?? CLAUDE_SDK_RUNTIME) !== CLAUDE_SDK_RUNTIME) return { delivered: false, reason: 'harness' }
  if ((run.status !== 'RUNNING' && run.status !== 'PENDING') || !deps.goingHere(params.runId)) return { delivered: false, reason: 'ended' }
  const process = deps.processFor(run.sessionId)
  if (!process?.steer(params.runId, params.text, params.steerId)) {
    // Its turn already answered: the run is ending. Otherwise its harness has not taken the turn yet.
    return { delivered: false, reason: process?.answeredRun(params.runId) ? 'ended' : 'starting' }
  }

  remember(params.steerId)
  logger.info(`run ${params.runId}: a steer by ${params.byUserId} was delivered`)
  return { delivered: true }
}

function remember(steerId: string): void {
  delivered.add(steerId)
  if (delivered.size > DELIVERED_KEPT) delivered.delete(delivered.values().next().value as string)
}
