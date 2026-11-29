/**
 * Tells the asking task's room that one of its asks changed (client protocol 1.9, `agentAskChanged`), so the task
 * page reads its cards again instead of asking on a beat. Ids only: every reader of the task already reads the ask's
 * card, and the event carries nothing of the question, the answer, its place or its state. Best effort: a page that
 * misses it reads the cards again when the task's run state moves or its socket reconnects.
 */
import { TASK_CLIENT_SOCKET, type AgentAskChangedClientEvent } from '@agenthix/core'

type Rooms = { to(room: string): { emit(event: string, data: AgentAskChangedClientEvent): void } }

export function agentAskChanged(taskId: string, askId: string): void {
  // Wasp keeps its socket.io server on the global, as every other room's emitter reads it.
  const io = (globalThis as { __wasp_io__?: Rooms }).__wasp_io__
  io?.to(`task:${taskId}`).emit(TASK_CLIENT_SOCKET.agentAskChanged, { taskId, askId })
}
