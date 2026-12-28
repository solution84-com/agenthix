import type { ReactNode } from 'react'
import { MessageCircle, MessagesSquare, Plus } from 'lucide-react'
import { Tooltip } from '@agenthix/ui/primitives'
import { ShellPanelButtons } from '../shared/layouts/ShellPanelButtons'
import { RailYou } from './RailYou'
import { CountBadge } from './CountBadge'
import type { DockValue, DockView } from './DockContext'
import { useConversationInbox } from './useConversationInbox'
import { DOCK_BUTTON, SELECTED } from './dockStyles'

/**
 * The right rail (polish round 1, f2): you and what comes to you. At the top, you (your menu) and Manage for
 * organisation admins; then the panel's three docked views, Chat, Conversations (with the count of conversations with
 * something unread) and New (a dot while a draft waits); then Questions, Notifications and Runs, which float. A press on a view
 * shows it in the panel; a press on the lit one hides the panel. Hidden, the rail is all that is left of the panel.
 */
export function RightRail({ dock }: { dock: DockValue }) {
  const { inbox } = useConversationInbox()
  const shown = dock.position !== 'collapsed'
  const lit = (view: DockView) => shown && dock.view === view
  const unread = inbox.unread
  const draftWaits = !!dock.draft && !lit('new')
  return (
    <nav aria-label="You and your conversations" data-testid="dock-bar" className={`flex w-14 shrink-0 flex-col items-center gap-2 overflow-y-auto bg-surface-0 py-3 ${shown ? 'border-l border-border-subtle' : ''}`}>
      <RailYou />
      <Divider />
      <RailView label="Chat" lit={lit('chat')} onPress={() => dock.toggleView('chat')}>
        <MessageCircle size={18} aria-hidden />
      </RailView>
      <RailView label="Conversations" words={unread ? `${unread} unread` : null} lit={lit('list')} onPress={() => dock.toggleView('list')}>
        <MessagesSquare size={18} aria-hidden />
        {unread > 0 && <CountBadge count={unread} />}
      </RailView>
      <RailView label="New conversation" words={draftWaits ? 'a draft waits' : null} lit={lit('new')} onPress={() => dock.toggleView('new')}>
        <Plus size={18} aria-hidden />
        {draftWaits && <span aria-hidden data-testid="draft-dot" className="absolute right-1 top-1 h-2 w-2 rounded-full bg-warning ring-2 ring-surface-0" />}
      </RailView>
      <Divider />
      <ShellPanelButtons />
    </nav>
  )
}

const Divider = () => <span aria-hidden className="my-1 w-6 shrink-0 border-t border-border-subtle" />

function RailView({ label, words = null, lit, onPress, children }: {
  label: string
  /** What its mark says, read after its name. */
  words?: string | null
  lit: boolean
  onPress: () => void
  children: ReactNode
}) {
  const name = words ? `${label}, ${words}` : label
  return (
    <Tooltip label={lit ? `${label} · press to hide (⌘J)` : label} side="left">
      <button
        type="button"
        aria-label={name}
        aria-pressed={lit}
        onClick={onPress}
        className={`relative ${DOCK_BUTTON} ${lit ? SELECTED : ''}`}
      >
        {children}
      </button>
    </Tooltip>
  )
}
