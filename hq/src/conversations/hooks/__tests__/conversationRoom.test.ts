import { describe, expect, it } from 'vitest'
import { CONVERSATION_SOCKET } from '../../../shared/conversations/protocol'
import { holdConversationRoom, joinConversationRoom, releaseConversationRoom } from '../conversationRoom'

describe("a conversation's room, held by every screen that listens to it", () => {
  it('leaves the room only when the last screen lets go, so a second screen closing never deafens the first', () => {
    const emitted: unknown[][] = []
    const socket = { emit: (...args: unknown[]) => { emitted.push(args) } }
    holdConversationRoom(socket, 'c1')
    holdConversationRoom(socket, 'c1')
    joinConversationRoom(socket, 'c1')
    releaseConversationRoom(socket, 'c1')
    expect(emitted.filter(e => e[0] === CONVERSATION_SOCKET.unsubscribe)).toEqual([])
    releaseConversationRoom(socket, 'c1')
    expect(emitted.filter(e => e[0] === CONVERSATION_SOCKET.unsubscribe)).toEqual([[CONVERSATION_SOCKET.unsubscribe, 'c1']])
    expect(emitted.filter(e => e[0] === CONVERSATION_SOCKET.subscribe)).toHaveLength(3)
  })
})
