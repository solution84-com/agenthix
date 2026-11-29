import { useState, type ReactNode } from 'react'
import { ChevronLeft, MessageSquarePlus, X } from 'lucide-react'
import { EmptyState, FOCUS_RING, MENU_ITEM } from '@agenthix/ui/primitives'
import { NewConversationBox } from '../../../conversations/components/NewConversationBox'
import { useConversationInbox } from '../../../dock/useConversationInbox'
import { useStartPlace, type PlaceRef } from '../../../dock/startPlace'
import { newestFirst, type InboxConversation } from '../../../shared/conversations/inbox'
import { agoWords } from '../../../artefacts/artefactWords'

const CLOSE = `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING} max-lg:h-11 max-lg:w-11`

/** How many of the person's recent conversations the picker offers. */
export const RECENT_SHOWN = 8

const placeWords = (c: InboxConversation) => (c.place.kind === 'space' ? 'Your space' : c.place.name)

/**
 * Chat for a file with no conversation behind it (artefacts spec section 6): *Talk about pricing.md in…*, the person's
 * recent conversations, newest first, or *New conversation*, in the file's place, which starts with the file
 * mentioned. Choosing a conversation pins the chat panel to it; sending the new one's first message opens it in the
 * chat, as every new conversation does.
 */
export function TalkAboutFile({ name, reference, place, phone, onClose, onChoose }: {
  name: string
  /** What the agent reads for the file, put in the new conversation's message box; none for a file with no name of its own. */
  reference?: string
  place: PlaceRef
  phone: boolean
  onClose: () => void
  onChoose: (conversationId: string) => void
}) {
  const [writing, setWriting] = useState(false)
  const title = `Talk about ${name} in…`
  return (
    <PickerPanel label={title} phone={phone} onClose={onClose}>
      <div className="flex shrink-0 items-center gap-1 border-b border-border-subtle px-3 py-2">
        {writing && (
          <button type="button" aria-label="Back to the conversations" onClick={() => setWriting(false)} className={CLOSE}>
            <ChevronLeft size={16} aria-hidden />
          </button>
        )}
        <h2 className="min-w-0 flex-1 truncate text-body font-medium text-text-primary">{writing ? 'New conversation' : title}</h2>
        <button type="button" aria-label="Close the chat" title="Close the chat" onClick={onClose} className={CLOSE}><X size={16} aria-hidden /></button>
      </div>
      {writing
        ? <NewAboutFile place={place} reference={reference} />
        : <RecentConversations onChoose={onChoose} onNew={() => setWriting(true)} />}
    </PickerPanel>
  )
}

function PickerPanel({ label, phone, onClose, children }: { label: string; phone: boolean; onClose: () => void; children: ReactNode }) {
  if (phone) {
    return (
      <>
        <div className="fixed inset-0 z-[60] bg-scrim" onClick={onClose} />
        <aside aria-label={label} data-testid="talk-about-file" className="fixed inset-x-0 bottom-0 top-24 z-[61] flex flex-col rounded-t-xl border border-border bg-surface-1 shadow-pop">
          {children}
        </aside>
      </>
    )
  }
  return (
    <aside aria-label={label} data-testid="talk-about-file" className="flex w-[400px] shrink-0 flex-col border-l border-border-subtle bg-surface-1">
      {children}
    </aside>
  )
}

function RecentConversations({ onChoose, onNew }: { onChoose: (conversationId: string) => void; onNew: () => void }) {
  const { inbox, loaded, unread } = useConversationInbox()
  const recent = newestFirst(inbox.conversations).slice(0, RECENT_SHOWN)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {unread ?? (!loaded
          ? <p role="status" className="px-2 py-3 text-small text-text-muted">Loading…</p>
          : recent.length === 0
            ? <div className="pt-2"><EmptyState variant="inline" title="No conversations yet" hint="Start a new one about this file." /></div>
            : (
              <ul aria-label="Recent conversations">
                {recent.map(c => (
                  <li key={c.id}>
                    <button type="button" onClick={() => onChoose(c.id)} className={MENU_ITEM}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{c.title || 'Conversation'}</span>
                        <span className="block truncate text-micro text-text-muted">{placeWords(c)} · {agoWords(c.lastMessageAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
      </div>
      <div className="shrink-0 border-t border-border-subtle p-2">
        <button type="button" onClick={onNew} className={MENU_ITEM}>
          <span aria-hidden className="mt-0.5 flex shrink-0 text-text-muted"><MessageSquarePlus size={14} /></span>
          <span className="min-w-0 flex-1">New conversation</span>
        </button>
      </div>
    </div>
  )
}

/** The new conversation's box, in the file's place, the file already mentioned in it. */
function NewAboutFile({ place, reference }: { place: PlaceRef; reference?: string }) {
  const start = useStartPlace(place)
  if (!start) return <p role="status" className="px-4 py-3 text-small text-text-muted">Loading…</p>
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-end" data-testid="talk-about-file-new">
      <p className="px-4 pt-2 text-small text-text-muted">In <span className="font-medium text-text-primary">{start.label}</span></p>
      <NewConversationBox
        key={`${start.home}:${start.projectId ?? ''}`}
        home={start.home} projectId={start.projectId} basePath={start.basePath}
        placeholder={start.placeholder} noAgentsNotice={start.noAgentsNotice}
        initialText={reference ? `${reference} ` : undefined}
        autoFocus
      />
    </div>
  )
}
