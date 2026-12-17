import { MessagesSquare } from 'lucide-react'
import { useDock, type DockValue } from './DockContext'
import { useConversationInbox } from './useConversationInbox'
import { CountBadge } from './CountBadge'
import { BUTTON_GHOST } from '@agenthix/ui/primitives'

/**
 * The chat on a phone while it is folded: one icon in the top bar, with the count of conversations with something
 * unread. It opens the panel full screen on the view last shown. Drawn only on a narrow window, which has no right rail.
 */
export function DockPhoneButton() {
  const dock = useDock()
  if (!dock || dock.width !== 'narrow') return null
  return <PhoneButton dock={dock} />
}

function PhoneButton({ dock }: { dock: DockValue }) {
  const { inbox } = useConversationInbox()
  const label = inbox.unread ? `Chat, ${inbox.unread} unread` : 'Chat'
  return (
    <button
      type="button"
      data-testid="dock-phone-button"
      aria-label={label}
      title="Chat"
      onClick={() => dock.show(dock.view === 'new' && !dock.draft ? 'chat' : dock.view)}
      className={`relative flex h-11 w-11 items-center justify-center rounded-lg ${BUTTON_GHOST}`}
    >
      <MessagesSquare size={18} aria-hidden />
      {inbox.unread > 0 && <CountBadge count={inbox.unread} />}
    </button>
  )
}
