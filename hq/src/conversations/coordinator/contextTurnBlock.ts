/**
 * The turn block of the lead's context (context.ts), appended to the turn's own message: what to do with cards, and
 * whether the person is listening.
 */
import type { LeadMessage } from '../contract'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { cardTurnBlock, listeningTurnBlock, type ContinuationStep } from '../lead/instructions'
import { voiceTurnBlock } from '../lead/voiceTurnBlock'
import type { ClaimedTurn } from './claim'
import { wasCapped } from './cards'

export function appendBlock(messages: LeadMessage[], block: string): LeadMessage[] {
  const last = messages[messages.length - 1]
  if (last?.role === 'user') return [...messages.slice(0, -1), { ...last, content: `${last.content}\n\n${block}` }]
  return [...messages, { role: 'user', content: block }]
}

/** While the voice turn block is on (`voiceBridge`): what it reads of the person who holds voice. */
export interface VoiceBlockOptions { adaptiveVoice: boolean; wentOnAfterHold: boolean; listener?: boolean; toneTag?: boolean }

/** Whether a turn answers a spoken message: the only turn whose model may hold it open (keep_listening). */
export function answersSpokenMessage(history: readonly ConversationMessageView[], turn: Pick<ClaimedTurn, 'trigger' | 'inputIds'>): boolean {
  return turn.trigger === 'MESSAGE' && history.some(m => turn.inputIds.includes(m.id) && m.role === 'PERSON' && m.spoken)
}

/**
 * What a turn that answers no person is told to do with the cards it takes, appended after them; and, when the
 * person is listening (voice), that they are.
 */
export function withTurnBlock(
  messages: LeadMessage[],
  history: readonly ConversationMessageView[],
  turn: Pick<ClaimedTurn, 'trigger' | 'inputIds' | 'continuations'>,
  listening = false,
  trailedOff = false,
  wentOnAfter: string | null = null,
  voiceBlock: VoiceBlockOptions | null = null,
  othersRead = false,
): LeadMessage[] {
  const inputs = history.filter(m => turn.inputIds.includes(m.id))
  const spoken = inputs.some(m => m.role === 'PERSON' && m.spoken)
  const voice = !listening ? null : voiceBlock
    ? voiceTurnBlock({
      spoken: spoken && turn.trigger === 'MESSAGE', adaptiveVoice: voiceBlock.adaptiveVoice, trailedOff: spoken && trailedOff,
      wentOn: spoken && (voiceBlock.wentOnAfterHold || wentOnAfter !== null), listener: voiceBlock.listener === true,
      toneTag: voiceBlock.toneTag === true, othersRead,
    })
    : listeningTurnBlock(spoken, spoken && trailedOff, spoken ? wentOnAfter : null, othersRead)
  if (turn.trigger === 'MESSAGE') return voice ? appendBlock(messages, voice) : messages
  const cards = inputs
  const titleOf = (operationId: string) => {
    const card = cards.find(m => m.operationId === operationId && m.kind === 'RESULT')
    return card?.kind === 'RESULT' ? card.body.title : 'the work'
  }
  const continuations: ContinuationStep[] = (turn.continuations ?? []).map(c => ({ title: titleOf(c.operationId), nextStep: c.nextStep }))
  const capped = cards.some(m => m.kind === 'RESULT' && wasCapped(m.body))
  const block = cardTurnBlock({ continuations, capped })
  return appendBlock(messages, voice ? `${block}\n${voice}` : block)
}
