/**
 * What a conversation's socket events carry (the unit's collaboration spec, section 5;
 * safeguards, section 5), so a screen places each in its viewer's one timeline without asking again:
 *
 * - a message's view in its timeline form (store/timeline.ts): its number is its time, and a channel's message names
 *   its channel;
 * - a running turn's streamed text, steps and state, the channel the turn answers in;
 * - an operation's change, its channel, and the count of outstanding work only of what the receiver may see.
 *
 * Asked by the room's emitter (coordinator/entitledEmit.ts) once per event, then once per receiver for what differs
 * between them.
 */
import { prisma } from 'wasp/server'
import { CONVERSATION_SOCKET, OUTSTANDING_OPERATION_STATES, type ConversationMessageView } from '../../shared/conversations/protocol'
import { viewerFilter } from '../members/reading'
import { canAccessPlace } from '../members/placeAccess'
import { projectPlace } from '../sourcePlaces'
import { answeredInOf } from './messages'
import { mayCarryAnsweredIn, withAnsweredIn } from './answeredIn'
import { partOfTurn } from './routing'
import { inTimelineAll } from './timeline'

/** For each receiver, what they are sent. */
export type ShownTo = (userId: string) => Promise<unknown>

/** Each turn's channel, once known: a turn's part never changes. */
const TURNS_KEPT = 500
const turnChannels = new Map<string, string | null>()

async function channelOfTurn(conversationId: string, turnId: string): Promise<string | null> {
  const key = `${conversationId}/${turnId}`
  if (turnChannels.has(key)) return turnChannels.get(key)!
  const channel = await partOfTurn(prisma, conversationId, turnId)
  turnChannels.set(key, channel)
  if (turnChannels.size > TURNS_KEPT) turnChannels.delete(turnChannels.keys().next().value!)
  return channel
}

const same = (payload: unknown): ShownTo => async () => payload

/** The project a line in place of an answer names, read from its stored row: a view never carries it. */
async function answeredInOfView(message: ConversationMessageView): Promise<string | null> {
  if (!mayCarryAnsweredIn(message)) return null
  const row = await prisma.conversationMessage.findUnique({ where: { id: message.id }, select: { role: true, kind: true, body: true } })
  return row ? answeredInOf(row) : null
}

/** How many of the conversation's outstanding operations this person may see. */
export async function outstandingShownTo(conversationId: string, userId: string): Promise<number> {
  const shown = await viewerFilter(conversationId, userId)
  const rows = await prisma.operation.findMany({
    where: { conversationId, state: { in: [...OUTSTANDING_OPERATION_STATES] }, ...shown.where() },
    select: { sourcePlaces: true, channelId: true },
  })
  return rows.filter(row => shown.sees(row)).length
}

const TURN_EVENTS: readonly string[] = [CONVERSATION_SOCKET.delta, CONVERSATION_SOCKET.steps, CONVERSATION_SOCKET.turn, CONVERSATION_SOCKET.replay]

/** What this event carries to each receiver; null when it is sent as it is. */
export async function shownAs(conversationId: string, event: string, payload: unknown): Promise<ShownTo | null> {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Record<string, unknown>
  if (event === CONVERSATION_SOCKET.message || event === CONVERSATION_SOCKET.messageUpdated) {
    const message = p.message as ConversationMessageView | undefined
    if (!message) return null
    const [shown] = await inTimelineAll([message])
    const projectId = await answeredInOfView(message)
    if (!projectId) return same({ ...p, message: shown })
    // The line names its project as data only to a receiver who can access it (answeredIn.ts).
    return async userId => ({ ...p, message: (await canAccessPlace(projectPlace(projectId), userId)) ? withAnsweredIn(shown!, projectId) : shown })
  }
  if (TURN_EVENTS.includes(event) && typeof p.turnId === 'string') {
    const channelId = await channelOfTurn(conversationId, p.turnId)
    return channelId ? same({ ...p, channelId }) : null
  }
  if (event === CONVERSATION_SOCKET.operation && typeof p.operationId === 'string') {
    const row = await prisma.operation.findUnique({ where: { id: p.operationId }, select: { channelId: true } })
    const base = row?.channelId ? { ...p, channelId: row.channelId } : p
    if (typeof p.outstanding !== 'number') return same(base)
    return async userId => ({ ...base, outstanding: await outstandingShownTo(conversationId, userId) })
  }
  return null
}
