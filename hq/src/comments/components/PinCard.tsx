import { useEffect } from 'react'
import { X } from 'lucide-react'
import type { CommentTarget, CommentView } from '@agenthix/core'
import { BUTTON_GHOST, FOCUS_RING } from '@agenthix/ui/primitives'
import { namesOf, useCommentPeople, type CommentPeople } from '../hooks/useCommentPeople'
import { useFileComments } from '../hooks/useFileComments'
import type { CommentMention } from './CommentMention'
import { CompactComment } from './CommentRow'

/**
 * A pin's card (the owner's walk, 28 Nov): the same compact card as the list's, one for each comment at that spot, with
 * Mention and *Open thread ›*, which opens the full thread in the side panel. The reply box, Resolve and ⋯ are in the
 * thread. Closed by ✕, Escape or the pin pressed again, which also let go of the chosen comment; it goes once none of
 * its comments is open. On a phone it is drawn in the sheet instead of beside the pin.
 */
export function PinCard({ comments, numbers, people, phone, selected, onClose, mention, onOpenThread }: {
  comments: readonly CommentView[]
  numbers: Map<string, number>
  people: CommentPeople
  phone: boolean
  selected: string | null
  onClose: () => void
  mention: CommentMention
  onOpenThread: (id: string) => void
}) {
  if (comments.length === 0) return null
  const first = numbers.get(comments[0].id) ?? 0
  return (
    <div data-testid="pin-card">
      <div className="flex items-center gap-2 pb-1">
        <span className="min-w-0 flex-1 truncate text-micro text-text-muted">
          {comments.length === 1 ? `Comment ${first}` : `${comments.length} comments here`}
        </span>
        <button type="button" aria-label="Close the card" title="Close" onClick={onClose}
          className={`flex ${phone ? 'h-11 w-11' : 'h-7 w-7'} shrink-0 items-center justify-center rounded-lg ${BUTTON_GHOST} ${FOCUS_RING}`}>
          <X size={14} aria-hidden />
        </button>
      </div>
      <div className="divide-y divide-border-subtle">
        {comments.map(c => (
          <CompactComment
            key={c.id} comment={c} n={numbers.get(c.id) ?? 0} people={people} lost={false} phone={phone}
            chosen={c.id === selected} mention={mention} onOpen={() => onOpenThread(c.id)}
          />
        ))}
      </div>
    </div>
  )
}

/** The card with what it reads: the file's comments (the panel's read) and the authors' names. */
export function LivePinCard({ file, ids, numbers, phone = false, selected, onClose, mention, onOpenThread }: {
  file: CommentTarget
  ids: readonly string[]
  numbers: Map<string, number>
  phone?: boolean
  selected: string | null
  onClose: () => void
  mention: CommentMention
  onOpenThread: (id: string) => void
}) {
  const { data } = useFileComments(file, false)
  const open = (data?.open ?? []) as CommentView[]
  const shown = ids.map(id => open.find(c => c.id === id)).filter((c): c is CommentView => !!c)
  const people = useCommentPeople(data?.seenBy ?? null, !!data, data ? namesOf(open) : null)
  const gone = !!data && shown.length === 0
  useEffect(() => { if (gone) onClose() }, [gone, onClose])
  return <PinCard comments={shown} numbers={numbers} people={people} phone={phone} selected={selected} onClose={onClose} mention={mention} onOpenThread={onOpenThread} />
}
