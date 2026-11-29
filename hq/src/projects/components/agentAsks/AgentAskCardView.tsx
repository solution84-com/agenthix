import { Pause } from 'lucide-react'
import type { AgentAskCard } from '@agenthix/core'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { OPEN_CONVERSATION, failedTitle, isOpenAsk } from './agentAskWords'

export type AgentAskPresses = {
  onOpenConversation: (conversationId: string) => void
}

const CARD = 'space-y-2 rounded-xl border border-border bg-card p-3'

/**
 * One ask on its task: hq's `line`, and for the run's person a failed ask says why in hq's words. Nothing of the
 * question or the answer is on it, since hq sends none.
 */
export function AgentAskCardView({ card, presses }: {
  card: AgentAskCard
  presses: AgentAskPresses
}) {
  const link = card.conversationId && (
    <button
      type="button"
      onClick={() => presses.onOpenConversation(card.conversationId!)}
      className={`rounded text-small text-link hover:underline ${FOCUS_RING}`}
    >
      {OPEN_CONVERSATION}
    </button>
  )

  if (card.state === 'FAILED' && card.failure) {
    return (
      <div data-testid="agent-ask-failed" data-ask={card.id} className={CARD}>
        <p className="text-small font-medium text-text-primary">{failedTitle(card)}</p>
        <p className="text-small text-text-secondary">{card.failure.text}</p>
        <p className="text-micro text-text-muted">{card.line}</p>
        {link}
      </div>
    )
  }

  return (
    <div data-testid="agent-ask-line" data-ask={card.id} className={isOpenAsk(card) ? CARD : 'px-1'}>
      <p className={`flex items-start gap-1.5 text-small ${isOpenAsk(card) ? 'text-text-secondary' : 'text-text-muted'}`}>
        {isOpenAsk(card) && <Pause size={12} aria-hidden className="mt-[4px] shrink-0" />}
        <span>{card.line}</span>
      </p>
      {link}
    </div>
  )
}
