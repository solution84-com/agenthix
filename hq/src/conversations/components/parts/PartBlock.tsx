import { createContext, useContext, type ReactNode } from 'react'
import { CornerDownRight, Lock } from 'lucide-react'
import type { ConversationPartView } from '@agenthix/core'
import { BUTTON_GHOST, FOCUS_RING } from '@agenthix/ui/primitives'
import { useParts } from './useConversationParts'
import { ONLY_YOU, placeMark, replyInLabel, samePart } from './partsWords'

/** The part a message is drawn in, for what may be done with it there (Share…). Null in the main conversation. */
export const InPartContext = createContext<ConversationPartView | null>(null)
export const useInPart = () => useContext(InPartContext)

/**
 * Messages only some members can read, as one block (spec section 5, *One timeline*): a quiet mark on its left edge,
 * "🔒 Payments only · you and Kernel" or "Only you" at its head, and *Reply in Payments* under it, which sets the
 * message box to that part. The block the box sends to is picked out. A part the screen does not know yet (a
 * channel opened since the parts were read) is drawn marked, with no words, until they are read again.
 */
export function PartBlock({ channelId, agentIds, children }: { channelId: string; agentIds: string[]; children: ReactNode }) {
  const parts = useParts()
  const part = parts?.partOf(channelId) ?? null
  const inUse = !!parts && !!part && samePart(parts.to, part)
  const agents = !parts ? [] : part?.kind === 'place' && part.agents ? parts.agentsOf(channelId) : agentIds.map(parts.agentName).filter((n): n is string => !!n)
  const mark = !part || !parts ? null : part.kind === 'place' ? placeMark(part, parts.myId, parts.nameOf, agents) : ONLY_YOU
  return (
    <div data-testid="part-block" data-channel={channelId} className={`relative space-y-3 border-l-2 pl-3 ${inUse ? 'border-text-secondary' : 'border-border-strong'}`}>
      {mark && (
        <p className="flex items-center gap-1.5 text-micro text-text-muted">
          <Lock size={12} aria-hidden className="shrink-0" />
          <span className="font-medium text-text-secondary">{mark}</span>
        </p>
      )}
      <InPartContext.Provider value={part}>{children}</InPartContext.Provider>
      {part && parts && part.kind === 'place' && (
        <button type="button" onClick={() => parts.setTo(part)}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-small text-text-secondary hover:text-text-primary max-lg:min-h-10 ${BUTTON_GHOST} ${FOCUS_RING}`}>
          <CornerDownRight size={14} aria-hidden />
          {replyInLabel(part)}
        </button>
      )}
    </div>
  )
}
