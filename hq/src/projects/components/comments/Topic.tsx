import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { BoardMenu, type BoardMenuItem } from '@agenthix/ui/board'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { TaskComment, type CommentThread } from '@agenthix/ui/tasks'
import { firstLine } from './firstLine'
import { TAP } from '../../planning/components/task/TaskRows'
import { useCommentDraft } from '../../commentDraft'
import type { Named } from './mentions'
import { TalkBox } from './TalkBox'
import type { CommentActs } from './useCommentActs'
import type { Said } from './said'

/** A topic's replies shown before the rest are asked for. */
const LAST = 2

function EditBox({ comment, acts, people, render, onDone }: { comment: Said; acts: CommentActs; people: readonly Named[]; render: (text: string) => ReactNode; onDone: () => void }) {
  const [text, setText] = useState(comment.content)
  // Whom it named stays someone it may name, though @ doesn't offer them now.
  const named = [...people, ...(comment.mentions ?? []).filter(m => !people.some(p => p.userId === m.userId))]
  return (
    <TalkBox
      editing me={null} people={named} label="Edit comment" action="Save" value={text} onChange={t => setText(t)} render={render} onCancel={onDone}
      onSend={async (words, mentions) => { await acts.edit(comment.id, words, mentions); onDone() }}
    />
  )
}

/**
 * One topic of a task's comments (tasks.md T12 to T16): what was first said, the last of what was answered, and one place
 * to answer it. A resolved one is a line until it is opened. Its ⋯ has what the reader may do with it.
 */
export function Topic({ topic: { comment: first, replies }, me, people, linked, acts, render, whyNot, admin, onMakeSubtask }: {
  topic: CommentThread<Said>
  me: Named | null
  people: readonly Named[]
  /** The comment of it a link names, if it does: all of it then shows. */
  linked: string | null
  acts: CommentActs
  render: (text: string, named?: readonly string[]) => ReactNode
  /** Why the person may not comment here. */
  whyNot?: string
  /** Removes anyone's. */
  admin: boolean
  /** Absent for someone who may not plan here. */
  onMakeSubtask?: (text: string) => void
}) {
  const resolved = !!first.resolvedAt
  const [open, setOpen] = useState(!!linked || !resolved)
  const [whole, setWhole] = useState(!!linked)
  const [editing, setEditing] = useState<string | null>(null)
  const [reply, setReply] = useCommentDraft(`${first.taskId}:${first.id}`)
  const now = new Date()
  // Settled or opened again, by this person or another, it folds or unfolds; a link that names it opens all of it.
  useEffect(() => { setOpen(!resolved || !!linked) }, [resolved]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (linked) { setOpen(true); setWhole(true) } }, [linked])
  const earlier = whole || replies.length <= LAST + 1 ? 0 : replies.length - LAST

  const own = (c: Said): BoardMenuItem[] => {
    if (whyNot) return []
    const mine = !!me && c.userId === me.userId && (c.open !== false || !!c.savedFromConversation)
    return [
      ...(mine && c.content ? [{ label: 'Edit', onSelect: () => setEditing(c.id) }] : []),
      ...(mine || admin ? [{ label: 'Remove', danger: true, separatorBefore: true, onSelect: () => acts.askRemove(c.id, c === first), disabledReason: c === first && replies.length ? 'It has replies' : undefined }] : []),
    ]
  }
  const menu: BoardMenuItem[] = [
    { label: 'Copy link', onSelect: () => acts.copyLink(first.id) },
    ...(onMakeSubtask && first.content ? [{ label: 'Make it a subtask', onSelect: () => onMakeSubtask(first.content) }] : []),
    ...own(first),
  ]
  const draw = (c: Said, items: BoardMenuItem[]) => (
    <TaskComment
      key={c.id} comment={c} me={me} now={now}
      renderContent={x => (editing === x.id
        ? <EditBox comment={x} acts={acts} people={people} render={render} onDone={() => setEditing(null)} />
        // Its writer took the words away, and replies they can't read kept the topic.
        : x.content ? render(x.content, (x.mentions ?? []).map(m => m.name)) : <p className="text-body text-text-muted">This comment was removed.</p>)}
      aside={
        <>
          {c === first && !whyNot && <Button size="sm" variant="ghost" className="max-sm:min-h-11" disabled={acts.busy} onClick={() => acts.resolve(c.id, !resolved)}>{resolved ? 'Reopen' : 'Resolve'}</Button>}
          <BoardMenu heading={c === first ? 'Topic' : 'Reply'} label={c === first ? 'This topic: more' : 'This reply: more'} items={items} className={TAP} />
        </>
      }
    />
  )
  const Icon = open ? ChevronDown : ChevronRight
  return (
    <div className="space-y-3 py-4 first:pt-0" data-testid="comment-thread">
      {resolved && (
        <button
          type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className={`flex w-full min-w-0 items-center gap-1.5 rounded text-left text-small text-text-secondary hover:text-text-primary max-sm:min-h-11 ${FOCUS_RING}`}
        >
          <Icon size={14} aria-hidden className="shrink-0 text-text-muted" /><span className="min-w-0 truncate font-medium">{firstLine(first.content) ?? 'A removed comment'}</span>
          <span className="shrink-0 text-text-muted">· {first.authorType === 'AGENT' ? first.agentName : first.userName} · {replies.length} {replies.length === 1 ? 'reply' : 'replies'} · Resolved</span>
        </button>
      )}
      {open && draw(first, menu)}
      {open && (
        <div className="ml-3 space-y-3 border-l border-border-subtle pl-5 sm:ml-8 sm:pl-4" data-testid="comment-replies">
          {earlier > 0 && (
            <button type="button" onClick={() => setWhole(true)} className={`rounded text-small font-medium text-text-secondary hover:text-text-primary max-sm:min-h-11 ${FOCUS_RING}`}>
              Show {earlier} earlier replies
            </button>
          )}
          {replies.slice(earlier).map(c => draw(c, own(c)))}
          <TalkBox me={me} people={people} label="Reply, or @ someone" action="Reply" value={reply} onChange={setReply} why={whyNot} render={render} onSend={(text, mentions) => acts.add(text, mentions, first.id)} />
        </div>
      )}
    </div>
  )
}
