import { X } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { CHAT_PATH } from '../../chat/chatComposer'
import { CardPlaceContext } from '../../agents/profile/cardPlace'
import { ConversationThread } from '../../conversations/components/ConversationThread'
import { useDockPlace } from '../../dock/useDockPlace'
import type { ConversationView } from '../../shared/conversations/protocol'

const CLOSE = `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING} max-lg:h-11 max-lg:w-11`

/**
 * The chat panel pinned to the artefact's conversation (artefacts spec section 6): the same thread as elsewhere, its own
 * header naming the conversation, its message box addressing it, and no conversation switcher; ✕ closes it. To talk
 * about something else, the person closes the artefact. On a phone it is a sheet from the foot of the screen.
 */
export function PinnedChat({ conversationId, conversation, phone, onClose, onLeft }: {
  conversationId: string
  conversation: ConversationView | undefined
  phone: boolean
  onClose: () => void
  /** The conversation was deleted or archived from its own menu: the artefact went with it, so the view closes. */
  onLeft: () => void
}) {
  const place = useDockPlace(conversation)
  const thread = (
    <CardPlaceContext.Provider value={place?.card ?? null}>
      <ConversationThread
        key={conversationId}
        conversationId={conversationId}
        listPath={place?.listPath ?? CHAT_PATH}
        onDeleted={onLeft}
        onArchived={onLeft}
      />
    </CardPlaceContext.Provider>
  )
  const label = `Chat, pinned to ${conversation?.title || 'its conversation'}`
  if (phone) {
    return (
      <>
        <div className="fixed inset-0 z-[60] bg-scrim" onClick={onClose} />
        <aside aria-label={label} data-testid="pinned-chat" className="fixed inset-x-0 bottom-0 top-24 z-[61] flex flex-col rounded-t-xl border border-border bg-surface-1 shadow-pop">
          <div className="flex shrink-0 items-center justify-between gap-2 px-2 pt-1">
            <span aria-hidden className="ml-[calc(50%-1.125rem)] block h-1 w-9 rounded-full bg-border" />
            <button type="button" aria-label="Close the chat" title="Close the chat" onClick={onClose} className={CLOSE}><X size={16} aria-hidden /></button>
          </div>
          <div className="min-h-0 flex-1">{thread}</div>
        </aside>
      </>
    )
  }
  return (
    <aside aria-label={label} data-testid="pinned-chat" className="relative flex w-[400px] shrink-0 flex-col border-l border-border-subtle bg-surface-1 [&_[data-testid=conversation-header]]:pr-12">
      <button type="button" aria-label="Close the chat" title="Close the chat" onClick={onClose} className={`absolute right-2 top-3 z-20 ${CLOSE}`}><X size={16} aria-hidden /></button>
      <div className="min-h-0 flex-1">{thread}</div>
    </aside>
  )
}
