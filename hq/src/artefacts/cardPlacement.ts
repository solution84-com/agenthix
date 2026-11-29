/**
 * Where an artefact's card sits in the thread (artefacts spec section 6): in the reply that showed it, in the part it
 * was shown in: under the first turn of its own part with a message written after the artefact was first shown
 * (`firstShownAt`, compared with each message's time, never its number, which counts per part): an agent
 * shows an artefact while its turn runs, before its reply is in the record; or under the reply still being written.
 * A card shown before the oldest message loaded waits for its page, as a finished run does. A channel's artefact is
 * drawn under a turn of that channel, so inside that channel's block; with no such turn loaded it is not drawn (it is
 * listed in the conversation's artefacts). A Share snapshot (`shownAfterSeq` null) is drawn by its share's message.
 */
import type { ThreadItem } from '../conversations/hooks/threadBlocks'
import type { ArtefactView } from './rows'
import { inShownOrder } from './artefactWords'

export const LIVE_KEY = 'live'
export const END_KEY = 'end'

type Written = { createdAt: string; channelId?: string | null }

/** When each of a turn's messages was written (its time, whatever number an event gave it). */
function timesOf(item: ThreadItem): number[] {
  if (item.kind !== 'turn') return []
  return [...item.cards, ...item.words, ...item.set, ...item.made].map(m => Date.parse((m as Written).createdAt))
}

/** The part a turn's messages are in: a channel's id, or null for the main conversation. */
function partOf(item: ThreadItem): string | null {
  if (item.kind !== 'turn') return null
  const first = [...item.cards, ...item.words, ...item.set, ...item.made][0] as Written | undefined
  return first?.channelId ?? null
}

/** The key a thread item's cards are drawn under: a turn's block key. */
export const placeKeyOf = (item: ThreadItem): string | null => (item.kind === 'turn' ? item.key : null)

/**
 * Each card's place: the key of the turn it goes under, `live` for the reply being written, `end` after everything
 * when no reply has followed. Cards in one place keep the order they were first shown.
 */
export function placeArtefactCards(
  artefacts: readonly ArtefactView[],
  { items, live, oldestSeq, hasMore }: { items: readonly ThreadItem[]; live: boolean; oldestSeq: number | null; hasMore: boolean },
): Map<string, ArtefactView[]> {
  const out = new Map<string, ArtefactView[]>()
  const put = (key: string, view: ArtefactView) => out.set(key, [...(out.get(key) ?? []), view])
  const turns = items.flatMap(item => {
    const key = placeKeyOf(item)
    return key ? [{ key, times: timesOf(item), part: partOf(item) }] : []
  })
  for (const view of inShownOrder(artefacts)) {
    if (view.shownAfterSeq === null || view.firstShownAt === null) continue
    if (view.state !== 'shown' && view.state !== 'removed') continue
    const after = Date.parse(view.firstShownAt)
    // Shown before the oldest message loaded: it waits for its page.
    if (hasMore && oldestSeq !== null && after < oldestSeq) continue
    const turn = turns.find(t => t.part === view.channelId && t.times.some(at => at > after))
    if (turn) put(turn.key, view)
    else if (view.channelId === null) put(live ? LIVE_KEY : END_KEY, view)
  }
  return out
}
