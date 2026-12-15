import type { ReactNode } from 'react'
import { AgentAvatar } from '../sessions/SessionComponents'
import { PersonAvatar } from '../people/PersonAvatar'
import { whenText } from './taskRunLines'

export interface CommentLike {
  id: string
  content: string
  createdAt: string | Date
  authorType: 'AGENT' | 'USER' | string
  agentName?: string | null
  agentHandle?: string | null
  /** Whose request an agent's comment answers: "Juniper, for Ada". */
  agentFor?: string | null
  /** Who wrote a person's comment: their name, or "You" for the reader's own. */
  userName?: string | null
  /** The person who wrote it, for their avatar's colour. */
  userId?: string | null
  /** The top-level comment this one replies to; null or absent on a top-level comment. */
  parentId?: string | null
  /** Saved to the task from its conversation (*Save to the task*). */
  savedFromConversation?: boolean
}

/** Who is reading, so their own comments carry their avatar. */
export interface CommentReader { userId: string; name: string }

// The app's own avatars: an agent's coloured initials, a person's initial on the colour of their id.
function Avatar({ comment, name, me }: { comment: CommentLike; name: string; me?: CommentReader | null }) {
  if (comment.authorType === 'AGENT') return <span className="mt-0.5"><AgentAvatar name={name} size="sm" /></span>
  const own = me && (comment.userId === me.userId || (!comment.userId && name === 'You'))
  const person = own ? me : { userId: comment.userId ?? name, name }
  return <span className="mt-0.5"><PersonAvatar person={person} src={null} size="sm" /></span>
}

function nameOf(comment: CommentLike) {
  return comment.authorType === 'AGENT'
    ? (comment.agentName ?? comment.agentHandle ?? 'Agent')
    : (comment.userName ?? 'You')
}

/**
 * One comment, wherever a task's comments are drawn: who wrote it and when, what can be done with it at the right of
 * that line (`aside`), its words, and Reply under them where it offers one.
 */
export function TaskComment<C extends CommentLike>({ comment, renderContent, aside, onReply, cannotReply, me, now }: {
  comment: C
  renderContent?: (comment: C) => ReactNode
  aside?: ReactNode
  onReply?: () => void
  /** Why Reply is greyed; left out with no `onReply`, there is no Reply. */
  cannotReply?: string
  me?: CommentReader | null
  now: Date
}) {
  const name = nameOf(comment)
  return (
    <div id={`comment-${comment.id}`} className="flex gap-2.5" data-testid="task-comment">
      <Avatar comment={comment} name={name} me={me} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-small font-medium text-text-secondary">{name}{comment.authorType === 'AGENT' && comment.agentFor ? `, for ${comment.agentFor}` : ''}</span>
          {comment.authorType === 'AGENT' && <span className="text-micro text-text-muted">Agent</span>}
          <time dateTime={new Date(comment.createdAt).toISOString()} className="text-micro text-text-muted">{whenText(comment.createdAt, now)}</time>
          {/* Taller than the words it stands beside, it takes no more room than they do. */}
          {aside && <span className="-my-1 ml-auto flex shrink-0 items-center gap-1 self-center max-sm:-my-3">{aside}</span>}
        </div>
        {comment.savedFromConversation && <p className="text-micro font-medium text-text-muted">Saved from the conversation</p>}
        {renderContent ? renderContent(comment) : <p className="whitespace-pre-wrap text-reading text-text-primary">{comment.content}</p>}
        {(onReply || cannotReply) && (
          <span title={onReply ? undefined : cannotReply} className="inline-block">
            <button
              type="button" onClick={onReply} disabled={!onReply}
              className="text-micro font-medium text-text-muted not-disabled:hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 max-sm:min-h-11 disabled:shadow-none"
            >
              Reply
            </button>
          </span>
        )}
      </div>
    </div>
  )
}
