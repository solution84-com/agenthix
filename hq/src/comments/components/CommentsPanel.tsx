import type { ReactNode } from 'react'
import { MessageSquareText, Plus, X } from 'lucide-react'
import type { CommentView } from '@agenthix/core'
import { BUTTON_GHOST, BUTTON_SECONDARY, FOCUS_RING, SegmentedControl } from '@agenthix/ui/primitives'
import { openTabWords } from '../commentWords'
import { SMALL_BUTTON } from './CommentRow'

export type CommentsTab = 'open' | 'resolved'

const CLOSE = (phone: boolean) => `flex ${phone ? 'h-11 w-11' : 'h-8 w-8'} shrink-0 items-center justify-center rounded-lg ${BUTTON_GHOST} ${FOCUS_RING}`

/** The empty list (the reference's 05 E): how to start, and who will read what is written. */
export function CommentsEmpty({ tab }: { tab: CommentsTab }) {
  const [title, hint] = tab === 'open'
    ? ['No comments yet', 'Press ＋ Add, then pick a part of what is open. Everyone who sees it can read what you write.']
    : ['Nothing resolved', 'Resolved comments are listed here for 30 days, then cleared.']
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" data-testid="comments-empty">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-text-muted"><MessageSquareText size={18} aria-hidden /></span>
      <p className="mt-3 text-small font-medium text-text-primary">{title}</p>
      <p className="mt-1 max-w-[260px] text-small text-text-secondary">{hint}</p>
    </div>
  )
}

/** Open | Resolved, with their counts, and ＋ Add for someone who may post. */
export function CommentsTabs({ tab, open, resolved, adding, mayAdd, phone, onTab, onAdd }: {
  tab: CommentsTab
  open: readonly CommentView[]
  resolved: readonly CommentView[]
  adding: boolean
  mayAdd: boolean
  phone: boolean
  onTab: (tab: CommentsTab) => void
  onAdd: () => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 px-4 pt-3">
      <SegmentedControl
        kind="tabs" label="Comments"
        value={tab} onChange={onTab}
        options={[{ value: 'open', label: openTabWords(open.length) }, { value: 'resolved', label: `Resolved · ${resolved.length}` }]}
      />
      <span className="flex-1" />
      {mayAdd && (
        <button type="button" aria-label="Add a comment" aria-pressed={adding} onClick={onAdd} className={`${SMALL_BUTTON(phone)} ${BUTTON_SECONDARY} ${adding ? '!bg-selected' : ''}`}>
          <Plus size={14} aria-hidden />Add
        </button>
      )}
    </div>
  )
}

/**
 * Comments mode of the view's one right panel (the unit's comments spec, section 6; the references 03 to 05): its
 * header says who sees the comments, with ✕; under it the list or a thread. On a phone it is a sheet from the bottom,
 * one of the two sheets with Chat, the page and its pins visible above it.
 */
export function CommentsPanel({ seenBy, phone, onClose, children }: {
  seenBy: string
  phone: boolean
  onClose: () => void
  children: ReactNode
}) {
  const head = (
    <div className="shrink-0 border-b border-border-subtle">
      <div className="flex items-center gap-1.5 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-small font-medium text-text-primary">Comments</div>
          <div className="truncate text-micro text-text-muted" data-testid="comments-seen-by">{seenBy}</div>
        </div>
        <button type="button" aria-label="Close comments" title="Close comments" onClick={onClose} className={CLOSE(phone)}><X size={16} aria-hidden /></button>
      </div>
    </div>
  )
  if (phone) {
    return (
      <aside aria-label="Comments" data-testid="comments-panel" className="fixed inset-x-0 bottom-0 top-[40%] z-[61] flex flex-col rounded-t-xl border border-border bg-surface-1 shadow-pop">
        <span aria-hidden className="mx-auto mb-0.5 mt-1.5 block h-1 w-9 shrink-0 rounded-full bg-border" />
        {head}
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </aside>
    )
  }
  return (
    <aside aria-label="Comments" data-testid="comments-panel" className="relative flex w-[400px] shrink-0 flex-col border-l border-border-subtle bg-surface-1">
      {head}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </aside>
  )
}
