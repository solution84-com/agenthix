/**
 * Which of a conversation's untaken messages the next turn answers (conversation layer spec, A message while a
 * reply streams): the oldest, and with it every message after it by the same author, until another author's.
 * A turn is built for one part of the conversation (adr-0206), so the batch also ends at a message written in another
 * part: what was sent to one channel and what was sent to everyone are answered by turns of their own. Parts are
 * numbered apart, so the oldest is the one written first.
 */
import type { ConversationQueueStateValue } from '../../shared/conversations/protocol'

export interface PendingMessage {
  id: string
  seq: number
  authorId: string | null
  createdAt: Date
  queueState: ConversationQueueStateValue | null
  /** The part it was written in; the main conversation when null or absent. */
  channelId?: string | null
}

export function nextBatch<M extends PendingMessage>(pending: readonly M[]): M[] {
  const ordered = [...pending].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.seq - b.seq)
  const first = ordered[0]
  if (!first) return []
  const batch: M[] = []
  for (const message of ordered) {
    if (message.authorId !== first.authorId || (message.channelId ?? null) !== (first.channelId ?? null)) break
    batch.push(message)
  }
  return batch
}
