import { Check, ChevronLeft } from 'lucide-react'
import type { CommentView } from '@agenthix/core'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { partName, resolvedWords, sendLines } from '../commentWords'
import type { FormResult } from '../hooks/useCommentActions'
import type { CommentPeople } from '../hooks/useCommentPeople'
import { CommentNumber, ThreadEntry } from './commentBits'
import type { CommentMention } from './CommentMention'
import { CommentMore, type CommentMenuActions } from './CommentRow'
import { ReplyBox } from './ReplyBox'

/** A comment's thread entries, in full: the comment first with where it was sent, then each reply in order. */
export function ThreadEntries({ comment, people }: { comment: CommentView; people: CommentPeople }) {
  return (
    <div className="space-y-3">
      <ThreadEntry person={people(comment.by)} at={comment.at} says={comment.says} sent={sendLines(comment.sends)} />
      {comment.replies.map(r => (
        <ThreadEntry key={r.id} person={people(r.by)} at={r.at} says={r.says} moved={r.movedFrom} />
      ))}
    </div>
  )
}

/**
 * A comment's thread in the panel (the reference's 03 C and 05 D): ‹ All comments and ⋯, the number and the part's
 * name, every entry with its author's picture and name, an agent's move under its words, then the reply box with
 * Mention and Resolve while it is open. A resolved thread says who resolved it and when, with no reply box: resolved is final.
 */
export function CommentThread({ comment, n, people, phone, mention, onBack, onReply, onResolve, menu }: {
  comment: CommentView
  mention?: CommentMention
  n: number
  people: CommentPeople
  phone: boolean
  onBack: () => void
  onReply: (says: string, conversationId: string | null) => Promise<FormResult>
  onResolve: () => void
  menu: CommentMenuActions
}) {
  const resolved = comment.state === 'resolved'
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="comment-thread">
      <div className="flex shrink-0 items-center gap-1 px-3 pt-3">
        <button type="button" onClick={onBack} className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-small text-text-secondary hover:bg-surface-hover max-lg:min-h-11 ${FOCUS_RING}`}>
          <ChevronLeft size={16} aria-hidden />All comments
        </button>
        <span className="flex-1" />
        <CommentMore label={`Comment ${n}`} menu={menu} phone={phone} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
        <div className="flex items-center gap-2 pb-2">
          <CommentNumber n={n} resolved={resolved} />
          <span className="min-w-0 flex-1 truncate text-small font-medium text-text-primary">{partName(comment.part)}</span>
        </div>
        <ThreadEntries comment={comment} people={people} />
        {resolved && comment.resolved ? (
          <p className="mt-3 flex items-center gap-1.5 text-micro text-text-muted">
            <Check size={12} aria-hidden />
            <span>{resolvedWords(people(comment.resolved.by).name, comment.resolved.at)}. Resolved is final.</span>
          </p>
        ) : comment.mayPost ? (
          <ReplyBox comment={comment} phone={phone} mention={mention} onReply={onReply} onResolve={onResolve} />
        ) : null}
      </div>
    </div>
  )
}
