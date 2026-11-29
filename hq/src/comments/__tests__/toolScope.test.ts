import { describe, expect, it } from 'vitest'
import { readOnlyOwnPlace, sendReaches, waitsForWorker, workerReachesComment } from '../toolScope'

const worker = { conversationId: 'launch', channelId: null, place: 'project:store' as const }

describe('what the comment tools reach (security rule 6) @SC-2259', () => {
  it('only comments sent to the calling worker\'s own conversation', () => {
    expect(sendReaches(worker, { conversationId: 'launch', channelId: null }, { sourcePlace: 'project:store' })).toBe(true)
    expect(sendReaches(worker, { conversationId: 'other', channelId: null }, { sourcePlace: 'project:store' })).toBe(false)
    expect(workerReachesComment(worker, [], { sourcePlace: null })).toBe(false)
  })

  it("of the main conversation, only a comment with no source place or the worker's own place's", () => {
    expect(sendReaches(worker, { conversationId: 'launch', channelId: null }, { sourcePlace: null })).toBe(true)
    expect(sendReaches(worker, { conversationId: 'launch', channelId: null }, { sourcePlace: 'project:pay' })).toBe(false)
  })

  it("never another channel's", () => {
    expect(sendReaches(worker, { conversationId: 'launch', channelId: 'pay-channel' }, { sourcePlace: 'project:store' })).toBe(false)
    expect(sendReaches({ ...worker, channelId: 'pay-channel' }, { conversationId: 'launch', channelId: 'pay-channel' }, { sourcePlace: 'project:pay' })).toBe(true)
  })

  it('waits for the worker while open and its latest entry is not this conversation\'s agent\'s reply', () => {
    expect(waitsForWorker('launch', 'open', [])).toBe(true)
    expect(waitsForWorker('launch', 'open', [{ byAgentId: 'kernel', writtenInConversationId: 'launch' }])).toBe(false)
    expect(waitsForWorker('launch', 'open', [{ byAgentId: 'kernel', writtenInConversationId: 'other' }])).toBe(true)
    expect(waitsForWorker('launch', 'resolved', [])).toBe(false)
  })

  it("hands a worker an agent's words only when its turn read nothing but the worker's place", () => {
    expect(readOnlyOwnPlace(worker, ['project:store'])).toBe(true)
    expect(readOnlyOwnPlace(worker, ['project:store', 'project:pay'])).toBe(false)
  })
})
