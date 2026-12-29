/**
 * A run whose machine was lost, or the connection to its agent, goes on in a new container, on its home machine or
 * another one with room (ADR-0242). It stays the same run: its row stays RUNNING, its limits go on, and its transcript
 * holds what it did in both. The harness resumes from what it had recorded of the conversation, which is on the home
 * machine's disk.
 */
import { hereInCluster } from '../cluster/here'
import { lostTouch } from '../cluster/lostLines'
import { agentContainerManager } from './AgentContainerManager'
import type { FailedTurn } from './runFailure'
import type { RunLaunchSink } from './runLaunchSink'
import { newStreamedRun } from './runEventLoop'
import type { RunLimitWatch } from './runLimitWatch'
import type { CapabilityHolder } from './capabilityRenewal'

/** A run that loses this many machines or connections more is failed, for a person to look at. */
export const MOST_RESTARTS = 3

export const RESTART_NOTICE = 'The machine this was running on stopped answering. It goes on, on another one…'

export const RECONNECT_NOTICE = 'The connection to this agent was lost. It goes on by itself, in a new container…'

export type Lost = 'machine' | 'connection'

/** Why what failed can go on in a new container; null when it failed for a reason of its own. The old one is given up: nothing starts until it has ended. */
export async function whatWasLost(sink: RunLaunchSink, since: number): Promise<Lost | null> {
  const lost = await sink.away?.lost() ? 'machine' : null
  const { containerName: name, pod } = sink
  const here = hereInCluster()
  if (!here || !name || !pod) return lost
  if (!lost && !await lostTouch(here.api, name, pod, since)) return null
  agentContainerManager.giveUp(name, pod)
  return lost ?? 'connection'
}

/** What a run keeps over its restarts. */
export type GoingRun = {
  turn: FailedTurn & { streamed: NonNullable<FailedTurn['streamed']> }
  limitWatch: RunLimitWatch | null
  restarts: number
  /** Renewed from when it was dispatched to its end (AgentEngine.run). */
  capability: CapabilityHolder
}

export const newGoingRun = (capability: CapabilityHolder): GoingRun =>
  ({ turn: { streamed: newStreamedRun() }, limitWatch: null, restarts: 0, capability })

/** Readies it for its next container. What it said is kept, and what it says next starts a paragraph of its own. */
export function restarted(run: GoingRun): void {
  run.restarts++
  const { streamed } = run.turn
  streamed.runFailed = false
  streamed.runError = undefined
  streamed.runCancelled = false
  if (streamed.fullReply && !streamed.fullReply.endsWith('\n\n')) streamed.fullReply += '\n\n'
}

/**
 * What the harness is told as it resumes. The message is given again, as it may have been lost before the harness
 * recorded it.
 */
export const continuePrompt = (message: string): string =>
  `The container you were working in was lost, and you are now in a new one. Your files are as you left them; \
programs you had started are gone. Whatever you were doing at that moment may or may not have finished, so check before \
you do it again. Then go on with the message you were working on:\n\n${message}`
