/**
 * The one timeline in parts (the unit's collaboration spec, section 5, *One timeline*), apart from React: the thread's
 * items in order, with each run of items from one channel gathered into a block, and the line where a place the viewer
 * lost was. The main conversation's items stand on their own, as before.
 */
import type { ConversationMessageView } from '../../../shared/conversations/protocol'
import type { ThreadItem } from '../../hooks/threadBlocks'

export type Segment =
  | { kind: 'item'; key: string; item: ThreadItem }
  | { kind: 'part'; key: string; channelId: string; items: ThreadItem[] }
  | { kind: 'lost'; key: string; name: string }

/** Where a lost place's blocks were: its name, and the time of the first of its messages the screen held. */
export type LostPlace = { name: string; at: number | null }

function firstOf(item: ThreadItem): ConversationMessageView | undefined {
  switch (item.kind) {
    case 'message': case 'request': return item.message
    case 'turn': return item.words[0] ?? item.cards[0] ?? item.set[0] ?? item.made[0]
    case 'run': return undefined
  }
}

/**
 * The channel an item was written in; null for the main conversation. The newcomer's line is written in their own
 * Private channel (only they read it) but stands where the earlier messages it speaks of were, as a line of its own.
 */
export function channelOf(item: ThreadItem): string | null {
  const first = firstOf(item)
  if (first?.kind === 'NOTICE' && (first.body as { newcomer?: unknown }).newcomer) return null
  return first?.channelId ?? null
}

export function itemKey(item: ThreadItem): string {
  switch (item.kind) {
    case 'message': case 'request': return item.message.id
    case 'run': return `run:${item.card.runId}`
    case 'turn': return item.key
  }
}

function timeOf(item: ThreadItem): number {
  if (item.kind === 'run') return item.card.endedAt ? new Date(item.card.endedAt).getTime() : Infinity
  return firstOf(item)?.seq ?? Infinity
}

/** The agents that wrote in these items, by id, in the order they first did. */
export function agentsIn(items: readonly ThreadItem[]): string[] {
  const ids: string[] = []
  for (const item of items) {
    const messages = item.kind === 'turn' ? [...item.words, ...item.cards] : item.kind === 'message' ? [item.message] : []
    for (const m of messages) if (m.role === 'AGENT' && m.agentId && !ids.includes(m.agentId)) ids.push(m.agentId)
  }
  return ids
}

export function segmentsOf(items: readonly ThreadItem[], lost: readonly LostPlace[] = []): Segment[] {
  const out: Segment[] = []
  const pending = [...lost].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))
  const placeLost = (before: number) => {
    while (pending.length > 0 && (pending[0]!.at ?? Infinity) <= before) {
      const l = pending.shift()!
      out.push({ kind: 'lost', key: `lost:${l.name}`, name: l.name })
    }
  }
  for (const item of items) {
    placeLost(timeOf(item))
    const channelId = channelOf(item)
    const last = out[out.length - 1]
    if (channelId && last?.kind === 'part' && last.channelId === channelId) { last.items.push(item); continue }
    const key = itemKey(item)
    out.push(channelId ? { kind: 'part', key: `part:${key}`, channelId, items: [item] } : { kind: 'item', key, item })
  }
  placeLost(Infinity)
  for (const l of pending) out.push({ kind: 'lost', key: `lost:${l.name}`, name: l.name })
  return out
}
