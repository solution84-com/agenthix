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
  /** When its writer last changed it: it then says "edited". */
  editedAt?: string | Date | null
  /** Saved to the task from its conversation (*Save to the task*). */
  savedFromConversation?: boolean
}

/** Who is reading, so their own comments carry their avatar. */
export interface CommentReader { userId: string; name: string }

// The app's own avatars: an agent's coloured initials, a person's initial on the colour of their id. Ringed in the page's
// colour, it sits on the thread's line.
function Avatar({ comment, name, me }: { comment: CommentLike; name: string; me?: CommentReader | null }) {
  const own = me && (comment.userId === me.userId || (!comment.userId && name === 'You'))
  const person = own ? me : { userId: comment.userId ?? name, name }
  return (
    <span className="relative mt-2 flex shrink-0 self-start rounded-full ring-4 ring-surface-1">
      {comment.authorType === 'AGENT' ? <AgentAvatar name={name} size="sm" /> : <PersonAvatar person={person} src={null} size="sm" />}
    </span>
  )
}

function nameOf(comment: CommentLike) {
  return comment.authorType === 'AGENT'
    ? (comment.agentName ?? comment.agentHandle ?? 'Agent')
    : (comment.userName ?? 'You')
}

/**
 * One comment, wherever a task's comments are drawn: its author's avatar, on the thread's line, beside a line that says
 * who wrote it and when, with what can be done with it at its right (`aside`), over its words. No card: like the
 * description at rest, the words sit flush, and topics are told apart by a line between them (owner's trial, 17 Dec).
 * `bare` is kept for an editor that is a box of its own.
 */
export function TaskComment<C extends CommentLike>({ comment, renderContent, aside, me, now, bare = false }: {
  comment: C
  renderContent?: (comment: C) => ReactNode
  aside?: ReactNode
  me?: CommentReader | null
  now: Date
  bare?: boolean
}) {
  const name = nameOf(comment)
  return (
    <div id={`comment-${comment.id}`} className="flex gap-2.5" data-testid="task-comment">
      <Avatar comment={comment} name={name} me={me} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 text-small text-text-secondary">
          <span className="font-medium text-text-primary">{name}{comment.authorType === 'AGENT' && comment.agentFor ? `, for ${comment.agentFor}` : ''}</span>
          {comment.authorType === 'AGENT' && <span className="text-micro text-text-muted">Agent</span>}
          <time dateTime={new Date(comment.createdAt).toISOString()} className="text-micro text-text-muted">{whenText(comment.createdAt, now)}</time>
          {comment.editedAt && <span title={`Edited ${whenText(comment.editedAt, now)}`} className="text-micro text-text-muted">edited</span>}
          {/* Taller than the words it stands beside, it takes no more room than they do. */}
          {aside && <span className="-my-1 ml-auto flex shrink-0 items-center gap-1 self-center max-sm:-my-3">{aside}</span>}
        </div>
        <div className={bare ? '' : 'min-w-0 space-y-1 break-words'}>
          {comment.savedFromConversation && <p className="text-micro font-medium text-text-muted">Saved from the conversation</p>}
          {renderContent ? renderContent(comment) : <p className="whitespace-pre-wrap text-reading text-text-primary">{comment.content}</p>}
        </div>
      </div>
    </div>
  )
}
