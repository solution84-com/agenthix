import { describe, expect, it } from 'vitest'
import type { ConversationMessageView } from '../../../../shared/conversations/protocol'
import { threadItems } from '../../../hooks/threadBlocks'
import { agentsIn, segmentsOf } from '../partSegments'

let n = 0
function msg(over: Partial<ConversationMessageView> & { channelId?: string; role?: string; text?: string; agentId?: string | null }): ConversationMessageView {
  n += 1
  const { text = `m${n}`, ...rest } = over
  return {
    id: `m${n}`, seq: n * 1000, kind: 'TEXT', role: 'PERSON', body: { text }, createdAt: new Date(n * 1000).toISOString(),
    authorId: 'sam', agentId: null, turnId: null, queueState: 'TAKEN', interrupted: false, operationId: null,
    ...rest,
  } as unknown as ConversationMessageView
}

describe('the one timeline in parts @SC-2280', () => {
  it('gathers each run of one channel into one block, in order, and leaves the main conversation as it was', () => {
    const items = threadItems([
      msg({ text: 'check last week’s refunds' }),
      msg({ role: 'AGENT', agentId: 'kernel', turnId: 't1', channelId: 'pay' }),
      msg({ channelId: 'pay', text: 'break it down by device' }),
      msg({ role: 'AGENT', agentId: 'kernel', turnId: 't2', channelId: 'pay' }),
      msg({ authorId: 'mia', text: 'Header looks good now.' }),
    ], { liveTurnId: null }).items
    const segments = segmentsOf(items)
    expect(segments.map(s => s.kind)).toEqual(['item', 'part', 'item'])
    const block = segments[1]!
    expect(block.kind === 'part' && block.channelId).toBe('pay')
    expect(block.kind === 'part' && block.items).toHaveLength(3)
    expect(block.kind === 'part' && agentsIn(block.items)).toEqual(['kernel'])
  })

  it('makes two blocks of one channel when the main conversation comes between them', () => {
    const items = threadItems([
      msg({ channelId: 'pay' }), msg({}), msg({ channelId: 'pay' }),
    ], { liveTurnId: null }).items
    expect(segmentsOf(items).map(s => s.kind)).toEqual(['part', 'item', 'part'])
  })

  it('puts the line for a lost place where its first block was, or at the end when the screen held none of it', () => {
    const a = msg({}), b = msg({}), c = msg({})
    const items = threadItems([a, b, c], { liveTurnId: null }).items
    const at = segmentsOf(items, [{ name: 'Payments', at: b.seq }])
    expect(at.map(s => s.kind === 'lost' ? `lost:${s.name}` : s.key)).toEqual([a.id, 'lost:Payments', b.id, c.id])
    expect(segmentsOf(items, [{ name: 'Payments', at: null }]).at(-1)).toMatchObject({ kind: 'lost', name: 'Payments' })
  })
})
