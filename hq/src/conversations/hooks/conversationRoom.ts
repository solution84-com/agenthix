/**
 * A conversation's socket room, shared by every screen that listens to it on the one socket. hq's `unsubscribe` takes
 * the socket out of the room whoever asked (`coordinator/socketRoom.ts`), so a second screen of the same conversation
 * (the dock's thread and an artefact's view, or its pinned chat) that closed would leave the first deaf. Each screen
 * holds the room here instead: it is joined by the first and left only when the last lets go.
 */
import { CONVERSATION_SOCKET } from '../../shared/conversations/protocol'

type RoomSocket = { emit: (event: string, ...args: unknown[]) => void }

const holders = new WeakMap<RoomSocket, Map<string, number>>()

function countsOf(socket: RoomSocket): Map<string, number> {
  let counts = holders.get(socket)
  if (!counts) {
    counts = new Map()
    holders.set(socket, counts)
  }
  return counts
}

/**
 * Holds the room for one screen and asks to join it (again, if it is already joined: a join is answered once the
 * socket is in, so each screen reads what it missed). The answer, if given, is called with whether it joined.
 */
export function holdConversationRoom(socket: RoomSocket, conversationId: string, answer?: (ok: unknown) => void): void {
  const counts = countsOf(socket)
  counts.set(conversationId, (counts.get(conversationId) ?? 0) + 1)
  joinConversationRoom(socket, conversationId, answer)
}

/** Asks to join again without holding it twice: after a reconnect, or to have a reply's text replayed. */
export function joinConversationRoom(socket: RoomSocket, conversationId: string, answer?: (ok: unknown) => void): void {
  if (answer) socket.emit(CONVERSATION_SOCKET.subscribe, conversationId, answer)
  else socket.emit(CONVERSATION_SOCKET.subscribe, conversationId)
}

/** Lets go of the room for one screen; the socket leaves it only when no screen holds it any more. */
export function releaseConversationRoom(socket: RoomSocket, conversationId: string): void {
  const counts = countsOf(socket)
  const left = (counts.get(conversationId) ?? 0) - 1
  if (left > 0) {
    counts.set(conversationId, left)
    return
  }
  counts.delete(conversationId)
  socket.emit(CONVERSATION_SOCKET.unsubscribe, conversationId)
}
