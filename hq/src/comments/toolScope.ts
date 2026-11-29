/**
 * What the comment tools reach (the unit's comments spec, *the agent's side*, section 2; security rules 6, 7 and 9;
 * collaboration safeguards section 1), as pure functions over the records, so each is tested on its own:
 *
 * - **A worker reaches** a comment only through a send to its own conversation: one into its own channel, or one into
 *   the main conversation of a comment with no source place or its own place's. No tool lists every comment on a
 *   file, and an id that was not sent there is answered as an unknown one.
 * - **Which comments wait for it**: open, and the latest entry is not a reply from this conversation's agent.
 * - **An agent's reply's words** go to a worker only when every reader of its part may read them and every place that
 *   reply's turn read is the worker's own (a worker is handed nothing of another place).
 */
import type { ArtefactWorker } from '../artefacts/scope'

export type SendFacts = { conversationId: string; channelId: string | null }
export type CommentFacts = { sourcePlace: string | null }

export function sendReaches(worker: ArtefactWorker, send: SendFacts, comment: CommentFacts): boolean {
  if (send.conversationId !== worker.conversationId) return false
  if (send.channelId !== null) return send.channelId === worker.channelId
  return comment.sourcePlace === null || comment.sourcePlace === worker.place
}

export function workerReachesComment(worker: ArtefactWorker, sends: readonly SendFacts[], comment: CommentFacts): boolean {
  return sends.some(s => sendReaches(worker, s, comment))
}

export type ThreadEntryFacts = { byAgentId: string | null; writtenInConversationId: string | null }

/** Open, and its latest entry is not this conversation's agent's own reply. */
export function waitsForWorker(conversationId: string, state: string, replies: readonly ThreadEntryFacts[]): boolean {
  if (state !== 'open') return false
  const last = replies[replies.length - 1]
  return !(last && last.byAgentId !== null && last.writtenInConversationId === conversationId)
}

/** Whether every place a reply's turn read is the worker's own. */
export function readOnlyOwnPlace(worker: Pick<ArtefactWorker, 'place'>, readPlaces: readonly string[]): boolean {
  return readPlaces.every(p => p === worker.place)
}
