import { useEffect } from 'react'
import { MessagesSquare, Plus } from 'lucide-react'
import { isFinal } from '@agenthix/ui/attention'
import { useQuery, getConversation } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import { CHAT_PATH } from '../chat/chatComposer'
import { ConversationThread } from '../conversations/components/ConversationThread'
import { HeaderInPanel, TitleInTopBar } from '../conversations/components/ConversationHeader'
import { CardPlaceContext } from '../agents/profile/cardPlace'
import type { DockValue, OpenConversation } from './DockContext'
import { DockHeader } from './DockHeader'
import { useDockPlace } from './useDockPlace'
import { useMarkSeen, useMarkShownRead } from './useMarkShownRead'

/**
 * The Chat view (polish round 1, f3): the conversation the person was last in, whatever opened it. With none open it
 * says so and offers the list and a new one; it never fills itself.
 */
export function DockChat({ dock, inSight, onMenu }: { dock: DockValue; inSight: boolean; onMenu: () => void }) {
  if (dock.open) return <DockedConversation dock={dock} open={dock.open} inSight={inSight} onMenu={onMenu} />
  return (
    <div data-testid="dock-chat-empty" className="flex min-h-0 flex-1 flex-col">
      <DockHeader dock={dock} title={<h2 className="truncate text-body font-medium text-text-primary">Chat</h2>} onMenu={onMenu} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-small text-text-muted">
        <p>No conversation is open.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => dock.show('list')} leadingIcon={<MessagesSquare size={14} aria-hidden />}>Conversations</Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => dock.show('new')} leadingIcon={<Plus size={14} aria-hidden />}>New conversation</Button>
        </div>
      </div>
    </div>
  )
}

function DockedConversation({ dock, open, inSight, onMenu }: {
  dock: DockValue
  open: OpenConversation
  /** In view in the panel: shown, and Chat is the view. */
  inSight: boolean
  onMenu: () => void
}) {
  const { conversationId } = open
  const { data: view, error } = useQuery(getConversation, { conversationId })
  // Gone for good (deleted, or not this person's): the thread says so, and this browser stops bringing it back.
  const gone = !view && error != null && isFinal(error)
  useEffect(() => { if (gone) dock.forget() }, [gone, dock])
  const place = useDockPlace(view)
  const listPath = place?.listPath ?? open.basePath ?? CHAT_PATH
  const narrow = dock.width === 'narrow'
  useMarkShownRead(inSight ? conversationId : null)
  const onSeen = useMarkSeen(conversationId, inSight)

  // The conversation's own header, inside the thread, is the panel's one bar (`HeaderInPanel`): its picture, title,
  // place and who, ⤢ and ⋯ at the panel's edge; the thread below keeps its own centred column. On a phone the panel's
  // header has the fold, the title (which the thread's header leaves to it there) and ⋮. Deleted or archived, it leaves Chat and the canvas stays.
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      {narrow && (
        <DockHeader
          dock={dock}
          onMenu={onMenu}
          title={<h1 className="truncate text-center text-body font-medium text-text-primary" title={view?.title || undefined}>{view?.title || 'New conversation'}</h1>}
        />
      )}
      <div className="min-h-0 flex-1">
        <TitleInTopBar.Provider value={narrow}>
        <HeaderInPanel.Provider value={!narrow}>
        <CardPlaceContext.Provider value={place?.card ?? null}>
          <ConversationThread
            key={conversationId}
            conversationId={conversationId}
            listPath={listPath}
            onSeen={onSeen}
            onDeleted={dock.close}
            onArchived={dock.close}
          />
        </CardPlaceContext.Provider>
        </HeaderInPanel.Provider>
        </TitleInTopBar.Provider>
      </div>
    </div>
  )
}
