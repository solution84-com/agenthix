/**
 * A channel's share of its turn's context (the unit's collaboration spec, section 6). A channel's turn reads the
 * channel's own messages and the main conversation's window, which only the main conversation's own compaction folds.
 * So a channel's fold keeps verbatim only what fits under the low mark after that main window: a channel's turn then
 * stays inside the model's window whatever the main conversation's size, up to the main conversation's high mark.
 *
 * Where the main window alone already reaches the low mark, the channel keeps none of its own, and every channel turn
 * would measure past the high mark until a main-conversation turn compacts the main conversation. A fold at the marks
 * is therefore written only once the channel has at least `MIN_CHANNEL_FOLD` of the window to fold: compaction stays
 * due, but finds too little and calls no model, until the channel's talk reaches it (or the main conversation is
 * compacted, after which the next channel turn measures under the high mark and is no longer due).
 */
import { COMPACT_LOW_MARK } from '../../shared/conversations/protocol'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import type { PartFilter } from '../members/parts'
import { readPartMessages } from '../store/messages'
import { withCommentCopies } from '../../comments/turnCopies'
import { windowOf } from '../coordinator/context'
import type { OpenedSegment } from './block'

/** The least share of the model's window a channel's fold at the marks takes in. */
export const MIN_CHANNEL_FOLD = 0.05

/** What a channel keeps verbatim: what is left under the low mark after the main window its turn reads. Pure. */
export function channelKeep(windowTokens: number, mainWindowTokens: number): number {
  return Math.max(0, COMPACT_LOW_MARK * windowTokens - mainWindowTokens)
}

/** Whether a fold at the marks that takes in `foldedTokens` is worth writing for a channel. Pure. */
export function channelFoldWorthIt(windowTokens: number, foldedTokens: number): boolean {
  return foldedTokens >= MIN_CHANNEL_FOLD * windowTokens
}

/**
 * The size of the main conversation's window a turn in the channel's part reads: its messages the part may be given,
 * after the main conversation's latest fold (coordinator/context.ts).
 */
export async function mainWindowTokens(
  conversationId: string, part: PartFilter, stored: readonly OpenedSegment[], tokensOf: (message: ConversationMessageView) => number,
): Promise<number> {
  const main = await withCommentCopies((await readPartMessages(conversationId, part)).main)
  return windowOf(main, stored.filter(s => !s.channelId)).reduce((sum, m) => sum + tokensOf(m), 0)
}
