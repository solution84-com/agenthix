/**
 * What a conversation is named from (the unit's collaboration spec, section 6; security rule 10, titles): only
 * records with no source place, so the title never tells a member of a place they cannot access.
 */
import { describe, expect, it, vi } from 'vitest'
import { titleSources, type TitleSourceDeps } from '../titleSources'
import { titleRequest } from '../titling'

const conversation = { id: 'conv', home: 'PROJECT' }
const deps = (over: Partial<TitleSourceDeps> = {}): TitleSourceDeps => ({
  firstAsk: vi.fn(async () => 'Why is checkout slow?'),
  replyLabel: async () => ({ sourcePlaces: [], channelId: null }),
  ...over,
})

describe('a title\'s sources', () => {
  it('takes the reply only when it drew on no place and was written in the main conversation', async () => {
    expect(await titleSources(conversation, 'Plain talk.', 'turn-1', deps())).toEqual({ ask: 'Why is checkout slow?', reply: 'Plain talk.' })
    for (const label of [{ sourcePlaces: ['project:payments'], channelId: null }, { sourcePlaces: [], channelId: 'ch-pay' }, null]) {
      expect(await titleSources(conversation, 'Refund 4411 was paid twice.', 'turn-1', deps({ replyLabel: async () => label }))).toEqual({ ask: 'Why is checkout slow?', reply: '' })
    }
    expect(await titleSources(conversation, 'Refund 4411.', undefined, deps())).toMatchObject({ reply: '' })
  })

  it('asks only for a first message that carries no place', async () => {
    const d = deps()
    await titleSources(conversation, 'x', 'turn-1', d)
    expect(d.firstAsk).toHaveBeenCalledWith('conv', true)
    expect(await titleSources(conversation, 'x', 'turn-1', deps({ firstAsk: async () => null }))).toBeNull()
  })

  it('in a task\'s conversation, is its first message and the reply', async () => {
    const task = deps({ replyLabel: async () => ({ sourcePlaces: ['project:payments'], channelId: null }) })
    expect(await titleSources({ id: 'conv', home: 'TASK' }, 'The reply.', 'turn-1', task)).toEqual({ ask: 'Why is checkout slow?', reply: 'The reply.' })
    expect(task.firstAsk).toHaveBeenCalledWith('conv', false)
  })

  it('sends the model nothing of a reply that was left out', () => {
    const request = titleRequest({ access: { providerId: 'p', providerName: 'P', provider: 'anthropic', model: 'm', apiKey: 'k' }, ask: 'Why is checkout slow?', reply: '', conversationId: 'conv', signal: new AbortController().signal })
    expect(request.messages).toEqual([{ role: 'user', content: 'The person said: Why is checkout slow?' }])
  })
})
