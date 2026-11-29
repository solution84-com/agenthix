import { useEffect, useRef } from 'react'
import { useSocket } from 'wasp/client/webSocket'
import { CONVERSATION_SOCKET, type ConversationArtefactEvent, type ConversationMessageEvent } from '@agenthix/core'
import { holdConversationRoom, joinConversationRoom, releaseConversationRoom } from '../../conversations/hooks/conversationRoom'

type LooseSocket = {
  on: (event: string, handler: (...args: never[]) => void) => void
  off: (event: string, handler: (...args: never[]) => void) => void
  emit: (event: string, ...args: unknown[]) => void
}

/**
 * A conversation's artefact events (artefacts spec section 5, *Instant updates*), and optionally its new messages, for a
 * screen that shows its artefacts without its thread: it holds the conversation's room for as long as it listens, and
 * joins again after a reconnect. The event carries ids only: the screen asks hq again, which checks access again.
 */
export function useArtefactEvents(
  conversationId: string | null,
  onArtefact: (event: ConversationArtefactEvent) => void,
  onMessage?: (event: ConversationMessageEvent) => void,
) {
  const { socket } = useSocket()
  const handlers = useRef({ onArtefact, onMessage })
  handlers.current = { onArtefact, onMessage }
  useEffect(() => {
    if (!conversationId) return
    const s = socket as unknown as LooseSocket
    const artefact = (e: ConversationArtefactEvent) => { if (e.conversationId === conversationId) handlers.current.onArtefact(e) }
    const message = (e: ConversationMessageEvent) => { if (e.conversationId === conversationId) handlers.current.onMessage?.(e) }
    const reconnect = () => joinConversationRoom(s, conversationId)
    s.on(CONVERSATION_SOCKET.artefact, artefact as never)
    s.on(CONVERSATION_SOCKET.message, message as never)
    s.on('connect', reconnect as never)
    holdConversationRoom(s, conversationId)
    return () => {
      s.off(CONVERSATION_SOCKET.artefact, artefact as never)
      s.off(CONVERSATION_SOCKET.message, message as never)
      s.off('connect', reconnect as never)
      releaseConversationRoom(s, conversationId)
    }
  }, [socket, conversationId])
}
