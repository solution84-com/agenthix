/**
 * What the coordinator tells the screens, in the conversation's socket room `conversation:<id>`, by the names
 * and shapes protocol.ts gives them. The room is joined only after the reading rule (socketRoom.ts), so
 * everything sent here reaches only people who may read the conversation, and each event
 * reaches only those of them entitled to what it carries (entitledEmit.ts).
 */
import {
  CONVERSATION_SOCKET,
  type ConversationDeltaEvent,
  type ConversationMessageEvent,
  type ConversationMessageView,
  type ConversationOperationEvent,
  type ConversationOperationLinesEvent,
  type ConversationStepsEvent,
  type ConversationSummariseEvent,
  type ConversationTurnEvent,
} from '../../shared/conversations/protocol'
import { emitToConversation, type EmitLabel, type RoomEmitter } from './entitledEmit'

export interface ConversationEvents {
  message(conversationId: string, message: ConversationMessageView): void
  messageUpdated(conversationId: string, message: ConversationMessageView): void
  delta(event: ConversationDeltaEvent): void
  turn(event: ConversationTurnEvent): void
  operation(event: ConversationOperationEvent): void
  operationLines(event: ConversationOperationLinesEvent): void
  /** The running reply's steps; a sink that shows no screen may leave it out. */
  steps?(event: ConversationStepsEvent): void
  /**
   * *Summarise now*'s progress; a sink that shows no screen may leave it out. A channel's (`channelId`) is told only
   * to the people who read that channel: a Private channel leaves no sign for anyone else.
   */
  summarise?(event: ConversationSummariseEvent, channelId?: string | null): void
}

export function conversationRoom(conversationId: string): string {
  return `conversation:${conversationId}`
}

function io(): RoomEmitter | undefined {
  // Set by the socket server when it starts (server/socket.ts); absent in a process with no socket server.
  return (globalThis as { __wasp_io__?: RoomEmitter }).__wasp_io__
}

function send(conversationId: string, event: string, payload: unknown, label: EmitLabel): void {
  emitToConversation(io(), conversationRoom(conversationId), conversationId, event, payload, label)
}

/** For the other things told to a conversation's room (an artefact or a comment changed, who holds voice). */
export function sendToConversationRoom(conversationId: string, event: string, payload: unknown, label: EmitLabel): void {
  send(conversationId, event, payload, label)
}

export const conversationEvents: ConversationEvents = {
  message(conversationId, message) {
    const event: ConversationMessageEvent = { conversationId, message }
    send(conversationId, CONVERSATION_SOCKET.message, event, { message: message.id })
  },
  messageUpdated(conversationId, message) {
    const event: ConversationMessageEvent = { conversationId, message }
    send(conversationId, CONVERSATION_SOCKET.messageUpdated, event, { message: message.id })
  },
  delta(event) {
    send(event.conversationId, CONVERSATION_SOCKET.delta, event, { turn: event.turnId })
  },
  turn(event) {
    send(event.conversationId, CONVERSATION_SOCKET.turn, event, { turn: event.turnId })
  },
  operation(event) {
    send(event.conversationId, CONVERSATION_SOCKET.operation, event, { operation: event.operationId })
  },
  operationLines(event) {
    send(event.conversationId, CONVERSATION_SOCKET.operationLines, event, { operation: event.operationId })
  },
  steps(event) {
    send(event.conversationId, CONVERSATION_SOCKET.steps, event, { turn: event.turnId })
  },
  summarise(event, channelId) {
    send(event.conversationId, CONVERSATION_SOCKET.summarise, event, channelId ? { channel: channelId } : 'open')
  },
}
