/** The zoom tools wired to the record and the window. */
import { prisma } from 'wasp/server'
import { COMPACT_HIGH_MARK } from '../../../shared/conversations/protocol'
import type { ConversationTool } from '../../contract'
import { appendMessage, toMessageView } from '../../store/messages'
import { conversationEvents } from '../../coordinator/events'
import { createZoomTools } from './tools'
import { contextWindowOf } from '../windows'
import { partFilterOf } from '../../members/parts'
import { readSegments } from '../segments'
import { placesOfTurn } from '../../coordinator/turnPlaces'
import { segmentsForPart } from '../partSegments'
import { lastTurnOfPart } from '../turnParts'
import type { TurnCapability } from '../../contract'

/** What the calling turn's part may be given (members/parts.ts): every zoom read goes through it. */
const partOf = (capability: TurnCapability) => partFilterOf(capability.conversationId, capability.channelId ?? null)

export { ZOOM_RULES } from './rules'

/** The window an expansion plans against before the conversation has a talking model. */
export const ZOOM_DEFAULT_WINDOW_TOKENS = 128_000

export const OFFER_TOOL = 'offer_new_conversation'

async function segmentsOf(capability: TurnCapability) {
  const stored = await readSegments(capability.conversationId)
  return segmentsForPart({ id: capability.conversationId }, stored, await partOf(capability))
}

export const zoomTools: ConversationTool[] = createZoomTools({
  segments: segmentsOf,
  async folded(capability) {
    return (await segmentsOf(capability)).length > 0
  },
  async messagesIn(capability, firstSeq, lastSeq, channelId) {
    // A segment folds one part's numbers (each part is numbered on its own): only that part's messages, and only those
    // the calling turn's part may be given.
    const part = await partOf(capability)
    const rows = await prisma.conversationMessage.findMany({
      where: { conversationId: capability.conversationId, ...(part.all ? {} : { channelId: channelId ?? null }), seq: { gte: firstSeq, lte: lastSeq } },
      orderBy: { seq: 'asc' },
    })
    return rows.filter(row => part.sees(row)).map(toMessageView)
  },
  async roomTokens(capability) {
    // The size of the context is what the last model call of the calling turn's part sent (long conversations, the
    // marks): each part is measured on its own (turnParts.ts).
    const [last, conversation] = await Promise.all([
      lastTurnOfPart(capability.conversationId, capability.channelId ?? null, { state: 'COMPLETED' }, 'createdAt'),
      prisma.conversation.findUnique({ where: { id: capability.conversationId }, select: { talkingModel: true } }),
    ])
    const window = conversation?.talkingModel ? contextWindowOf(conversation.talkingModel) : ZOOM_DEFAULT_WINDOW_TOKENS
    return Math.max(0, Math.floor(window * COMPACT_HIGH_MARK) - (last?.contextTokens ?? 0))
  },
  async offerNewConversation(capability, about) {
    const { message } = await appendMessage({
      conversationId: capability.conversationId,
      role: 'PLATFORM',
      kind: 'ACTION',
      body: { text: `You could carry on with ${about} in a new conversation`, toolName: OFFER_TOOL },
      agentId: capability.agentId,
      turnId: capability.turnId,
      // The words are the lead's, drawn from what its turn had read, and go where its turn answers.
      alsoFrom: placesOfTurn(capability.turnId) ?? [],
      ...(placesOfTurn(capability.turnId) && { onlyFrom: true }),
      ...(capability.channelId ? { channelId: capability.channelId } : {}),
    })
    conversationEvents.message(capability.conversationId, message)
  },
})
