import type { ReactNode } from 'react'
import { ChevronDown, EllipsisVertical } from 'lucide-react'
import type { DockValue } from './DockContext'
import { useConversationInbox } from './useConversationInbox'
import { CountBadge } from './CountBadge'
import { DOCK_BUTTON } from './dockStyles'

/** A view's header in the panel: its title, then its actions. On a phone, ⌄ folds the panel away first and ⋮ opens the menu last. */
export function DockHeader({ dock, title, actions, onMenu }: { dock: DockValue; title: ReactNode; actions?: ReactNode; onMenu: () => void }) {
  const narrow = dock.width === 'narrow'
  return (
    <header data-testid="dock-header" className="flex h-12 shrink-0 items-center gap-2 border-b border-border-subtle px-3">
      {narrow && <FoldButton dock={dock} />}
      <div className="min-w-0 flex-1">{title}</div>
      {actions && <div data-testid="dock-actions" className="flex shrink-0 items-center gap-1">{actions}</div>}
      {narrow && <PhoneMenuButton onMenu={onMenu} />}
    </header>
  )
}

/** On a phone, ⌄ folds the panel away. */
export function FoldButton({ dock }: { dock: DockValue }) {
  return (
    <button type="button" aria-label="Fold the chat away" title="Fold the chat away" onClick={() => dock.setPosition('collapsed')} className={DOCK_BUTTON}>
      <ChevronDown size={16} aria-hidden />
    </button>
  )
}

/** On a phone, ⋮ opens the chat's menu, with the count of conversations with something unread. */
export function PhoneMenuButton({ onMenu }: { onMenu: () => void }) {
  const { inbox } = useConversationInbox()
  return (
    <button
      type="button"
      aria-label={inbox.unread ? `Chat menu, ${inbox.unread} unread` : 'Chat menu'}
      title="Chat menu"
      onClick={onMenu}
      className={`relative ${DOCK_BUTTON}`}
    >
      <EllipsisVertical size={16} aria-hidden />
      {inbox.unread > 0 && <CountBadge count={inbox.unread} />}
    </button>
  )
}
