import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { BoardMenu, type BoardMenuItem } from '@agenthix/ui/board'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { TaskComment, type CommentThread } from '@agenthix/ui/tasks'
import { firstLine } from './firstLine'
import { TAP } from '../../planning/components/task/TaskRows'
import { draftIn, editDraft, replyDraft, setCommentDraft, useCommentDraft } from '../../commentDraft'
import type { Named } from './mentions'
import { TalkBox } from './TalkBox'
import type { CommentActs } from './useCommentActs'
import type { Said } from './said'

/** A topic's replies shown before the rest are asked for. */
const LAST = 2
const TOPIC_REMOVED = 'This topic was removed.'

function EditBox({ comment, acts, people, render, whyNot, removed, onDone }: {
  comment: Said
  acts: CommentActs
  people: readonly Named[]
  render: (text: string) => ReactNode
  whyNot?: string
  /** The comment is gone: its words can be posted anew, in its topic where that is still there. */
  removed: 'reply' | 'topic' | null
  onDone: () => void
}) {
  const [text, setText] = useCommentDraft(editDraft(comment.taskId, comment.id))
  // Whom it named stays someone it may name, though @ doesn't offer them now.
  const named = [...people, ...(comment.mentions ?? []).filter(m => !people.some(p => p.userId === m.userId))]
  return (
    <TalkBox
      editing me={null} people={named} label="Edit comment" action={removed ? (removed === 'topic' ? 'Start a new topic' : 'Add as a reply') : 'Save'}
      value={text} onChange={setText} render={render} why={whyNot} onCancel={onDone} note={removed && (removed === 'topic' ? TOPIC_REMOVED : 'This reply was removed.')}
      onSend={async (words, mentions) => {
        if (!removed) await acts.edit(comment.id, words, mentions)
        else await acts.add(words, mentions, removed === 'reply' ? comment.parentId ?? undefined : undefined)
        onDone()
      }}
    />
  )
}

/**
 * One topic of a task's comments (tasks.md T12 to T16): what was first said, the last of what was answered, and one place
 * to answer it. A resolved one is a line until it is opened. Its ⋯ has what the reader may do with it.
 *
 * While this person has a reply or an edit open in it, nobody else's change takes that away: resolved, it stays open
 * and where it was; removed, what they are writing stays, to start a new topic with.
 */
export function Topic({ topic: { comment: first, replies }, me, people, linked, acts, render, whyNot, admin, removed = false, stayed = false, onHolds, onMakeSubtask }: {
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
  /** It is gone, and stays only for what this person is writing in it. */
  removed?: boolean
  /** It was resolved while they were writing in it. */
  stayed?: boolean
  /** Told whether this person has a box open in it. */
  onHolds?: (topicId: string, holds: boolean) => void
  /** Absent for someone who may not plan here. */
  onMakeSubtask?: (text: string) => void
}) {
  const resolved = !!first.resolvedAt
  const [open, setOpen] = useState(!!linked || !resolved)
  const [whole, setWhole] = useState(!!linked)
  const [editing, setEditing] = useState<string | null>(() => [first, ...replies].find(c => draftIn(editDraft(c.taskId, c.id)))?.id ?? null)
  const [replying, setReplying] = useState(false)
  const [reply, setReply] = useCommentDraft(replyDraft(first.taskId, first.id))
  const [, setEdit] = useCommentDraft(editDraft(first.taskId, editing ?? ''))
  const holds = replying || reply !== '' || editing !== null
  const tell = useRef(onHolds)
  tell.current = onHolds
  useEffect(() => { tell.current?.(first.id, holds) }, [first.id, holds])
  // The comment being changed, as it last was: one removed meanwhile stays in its place until they are done.
  const edited = useRef<Said | null>(null)
  if (editing === null) edited.current = null
  else edited.current = [first, ...replies].find(c => c.id === editing) ?? edited.current
  const lost = edited.current && edited.current.id !== first.id && !replies.some(c => c.id === editing) ? edited.current : null
  const listed = removed ? [] : lost ? [...replies, lost].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt)) : replies
  const now = new Date()
  // Settled or opened again, by this person or another, it folds or unfolds; a link that names it opens all of it.
  useEffect(() => { if (!holds) setOpen(!resolved || !!linked) }, [resolved, holds]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (linked) { setOpen(true); setWhole(true) } }, [linked])
  const changing = listed.findIndex(c => c.id === editing)
  const earlier = whole || listed.length <= LAST + 1 ? 0 : Math.min(listed.length - LAST, changing < 0 ? Infinity : changing)
  const edit = (c: Said) => { setCommentDraft(editDraft(c.taskId, c.id), c.content); setEditing(c.id) }
  const editDone = () => { setEdit(''); setEditing(null) }

  const own = (c: Said): BoardMenuItem[] => {
    if (whyNot) return []
    const mine = !!me && c.userId === me.userId && (c.open !== false || !!c.savedFromConversation)
    return [
      ...(mine && c.content ? [{ label: 'Edit', onSelect: () => edit(c) }] : []),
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
      key={c.id} comment={c} me={me} now={now} bare={editing === c.id}
      renderContent={x => (editing === x.id
        ? <EditBox comment={x} acts={acts} people={people} render={render} whyNot={whyNot} removed={removed ? 'topic' : lost ? 'reply' : null} onDone={editDone} />
        // Its writer took the words away, and replies they can't read kept the topic.
        : x.content ? render(x.content, (x.mentions ?? []).map(m => m.name)) : <p className="text-body text-text-muted">This comment was removed.</p>)}
      aside={removed || c === lost ? undefined : (
        <>
          {c === first && !whyNot && <Button size="sm" variant="ghost" className="max-sm:min-h-11" disabled={acts.busy} onClick={() => acts.resolve(c.id, !resolved)}>{resolved ? 'Reopen' : 'Resolve'}</Button>}
          <BoardMenu heading={c === first ? 'Topic' : 'Reply'} label={c === first ? 'This topic: more' : 'This reply: more'} items={items} className={TAP} />
        </>
      )}
    />
  )
  const Icon = open ? ChevronDown : ChevronRight
  return (
    <div className="space-y-3" data-testid="comment-thread">
      {resolved && !stayed && !removed && (
        <button
          type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className={`flex w-full min-w-0 items-center gap-1.5 rounded text-left text-small text-text-secondary hover:text-text-primary max-sm:min-h-11 ${FOCUS_RING}`}
        >
          <Icon size={14} aria-hidden className="shrink-0 text-text-muted" /><span className="min-w-0 truncate font-medium">{firstLine(first.content) ?? 'A removed comment'}</span>
          <span className="shrink-0 text-text-muted">· {first.authorType === 'AGENT' ? first.agentName : first.userName} · {replies.length} {replies.length === 1 ? 'reply' : 'replies'} · Resolved</span>
        </button>
      )}
      {open && (
        // Open, the topic is one thread: a line down its avatars, from what was first said to the box to answer it,
        // drawn under them.
        <div className="relative isolate space-y-3">
          <span aria-hidden className="absolute top-5 bottom-5 left-3 -z-10 w-px -translate-x-1/2 bg-border" />
          {removed && editing !== first.id ? <p className="ml-8.5 text-body text-text-secondary">{TOPIC_REMOVED}</p> : draw(first, menu)}
          {!(removed && editing === first.id) && (
            <div className="space-y-3" data-testid="comment-replies">
              {earlier > 0 && (
                <button type="button" onClick={() => setWhole(true)} className={`ml-8.5 rounded text-small font-medium text-text-secondary hover:text-text-primary max-sm:min-h-11 ${FOCUS_RING}`}>
                  Show {earlier} earlier replies
                </button>
              )}
              {listed.slice(earlier).map(c => draw(c, own(c)))}
              <TalkBox closedAs="Reply" me={me} people={people} label="Reply, or @ someone" heading="Reply" action={removed ? 'Start a new topic' : 'Reply'} value={reply} onChange={setReply} why={whyNot} render={render} onOpen={setReplying}
                note={stayed && !removed && 'This topic was resolved. A reply reopens it.'} onSend={(text, mentions) => acts.add(text, mentions, removed ? undefined : first.id)} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
