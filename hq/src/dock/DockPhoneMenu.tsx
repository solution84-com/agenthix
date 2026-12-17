import type { ReactNode } from 'react'
import { MessageCircle, MessagesSquare, Plus } from 'lucide-react'
import { FOCUS_RING_INSET } from '@agenthix/ui/primitives'
import { formatCount } from '../shared/layouts/useShellCounts'
import type { DockValue, DockView } from './DockContext'
import { useConversationInbox } from './useConversationInbox'

const ITEM = `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body text-text-primary hover:bg-surface-hover active:bg-surface-pressed ${FOCUS_RING_INSET}`

/**
 * The phone's ⋮ menu sheet: the panel's three views, as the right rail has them on a computer: Chat, Conversations with
 * the count of conversations with something unread, and New conversation, marked while a draft waits.
 */
export function DockPhoneMenu({ dock, onChosen }: { dock: DockValue; onChosen: () => void }) {
  const { inbox } = useConversationInbox()
  const go = (view: DockView) => { onChosen(); dock.show(view) }
  return (
    <div data-testid="dock-phone-menu" className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
      <Item icon={<MessageCircle size={18} aria-hidden className="text-text-muted" />} chosen={dock.view === 'chat'} onClick={() => go('chat')}>Chat</Item>
      <Item icon={<MessagesSquare size={18} aria-hidden className="text-text-muted" />} chosen={dock.view === 'list'} onClick={() => go('list')}>
        <span className="flex-1">Conversations</span>
        {inbox.unread > 0 && <span aria-label={`${inbox.unread} unread`} className="min-w-5 rounded-full bg-text-primary px-1.5 text-center text-micro font-medium text-surface-1">{formatCount(inbox.unread)}</span>}
      </Item>
      <Item icon={<Plus size={18} aria-hidden className="text-text-muted" />} chosen={dock.view === 'new'} onClick={() => go('new')}>
        <span className="flex-1">New conversation</span>
        {dock.draft && <span className="text-small text-text-muted">draft</span>}
      </Item>
    </div>
  )
}

function Item({ icon, chosen, onClick, children }: { icon: ReactNode; chosen: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-current={chosen ? 'true' : undefined} onClick={onClick} className={`${ITEM} ${chosen ? 'font-medium' : ''}`}>
      {icon}
      {typeof children === 'string' ? <span className="flex-1">{children}</span> : children}
    </button>
  )
}
