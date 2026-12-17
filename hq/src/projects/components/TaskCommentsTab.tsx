import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { CircleHelp } from 'lucide-react'
import { useQuery, getTaskComments, getTaskMentionPeople } from 'wasp/client/operations'
import { useSocket, useSocketListener } from 'wasp/client/webSocket'
import { useAuth } from 'wasp/client/auth'
import { threadComments, type CommentThread } from '@agenthix/ui/tasks'
import { EmptyState, FOCUS_RING, Tooltip } from '@agenthix/ui/primitives'
import { toast, useBackgroundRead } from '@agenthix/ui/attention'
import { MarkdownMessage, type MarkdownEmbedContext } from '../../shared/components/MarkdownMessage'
import { useSignedInPerson } from '../../shared/components/sidebar/useSignedInPerson'
import type { TaskRights } from '../../shared/hooks/useTaskRights'
import { useCommentDraft, useTaskDrafts } from '../commentDraft'
import { firstLine } from './comments/firstLine'
import type { ParentTask } from '../planning/components/task/addTo'
import { CreateSubtask } from '../planning/components/task/CreateSubtask'
import { subtaskType } from '../newTask/newTaskState'
import { useNewTaskPlaces } from '../pages/NewTaskInMenu'
import { remarkMentions } from './comments/mentions'
import { shownComments, type Said } from './comments/said'
import { TalkBox } from './comments/TalkBox'
import { Topic } from './comments/Topic'
import { keepOrder, openingOrder } from './comments/topicOrder'
import { useCommentActs } from './comments/useCommentActs'

const WHAT_FOR = 'For the task’s record: people and every run read it. To get something answered or done now, use Talk.'

/**
 * A task's comments, by topic (tasks.md T12 to T17): where a new one is started, on top; then the open ones, the latest
 * activity first, then those resolved, each a line. The order is set when they are first read and kept. Whoever sees the
 * task writes here. Read again as others write.
 */
export function TaskCommentsTab({ task, rights, seesWork = true, embed, focusCommentId = null, offered, order }: {
  task: ParentTask
  rights: TaskRights
  seesWork?: boolean
  embed?: MarkdownEmbedContext
  /** A comment to bring into view, from the address: a mention's link, Copy link, an Activity line. */
  focusCommentId?: string | null
  /** Changes when words are put in the new topic's box (a run's result, shared). */
  offered?: number
  /** The order the topics were first read in; the page holds it, so it outlasts a change of tab. */
  order?: MutableRefObject<string[] | null>
}) {
  const query = useQuery(getTaskComments, { taskId: task.id })
  const { data, refetch } = query
  const read = useBackgroundRead(query, { what: 'The comments' })
  const people = useQuery(getTaskMentionPeople, { taskId: task.id }, { enabled: !rights.whyNotComment }).data ?? []
  const places = useNewTaskPlaces()
  const { socket, isConnected } = useSocket()
  const { data: user } = useAuth()
  const { username } = useSignedInPerson()
  const [draft, setDraft] = useCommentDraft(task.id)
  const [making, setMaking] = useState<string | null>(null)
  const acts = useCommentActs(task.id, task.key)
  const ownOrder = useRef<string[] | null>(null)
  const kept = order ?? ownOrder

  useEffect(() => {
    if (isConnected && socket) socket.emit('subscribeToTask', task.id as never)
  }, [isConnected, socket, task.id])
  const readAgain = useCallback((c: { taskId?: string }) => { if (c.taskId === task.id) void refetch() }, [task.id, refetch])
  useSocketListener('taskCommentAdded', readAgain)
  useSocketListener('taskCommentChanged', readAgain)

  const comments = shownComments(data ?? [])
  const known = !!data
  const current = threadComments(comments)
  if (known && kept.current === null) kept.current = openingOrder(current)
  // The topics this person has a box open in, each with whether it was resolved when they opened it: those keep their
  // place until they are done, whatever anyone does to them meanwhile.
  const [held, setHeld] = useState<ReadonlyMap<string, boolean>>(new Map())
  const last = useRef(new Map<string, CommentThread<Said>>())
  for (const t of current) last.current.set(t.comment.id, t)
  const onHolds = useCallback((topicId: string, holds: boolean) => setHeld((h) => {
    if (h.has(topicId) === holds) return h
    const next = new Map(h)
    if (holds) next.set(topicId, !!last.current.get(topicId)?.comment.resolvedAt)
    else next.delete(topicId)
    return next
  }), [])
  const replies = useTaskDrafts(task.id).flatMap(d => d.topicId ?? [])
  const removed = [...new Set([...held.keys(), ...replies])].filter(id => known && !current.some(t => t.comment.id === id))
    .map(id => last.current.get(id) ?? { comment: { id, taskId: task.id, content: '', createdAt: new Date() } as Said, replies: [] })
  useEffect(() => {
    if (!focusCommentId || !known) return
    // Once its topic has unfolded.
    const frame = requestAnimationFrame(() => document.getElementById(`comment-${focusCommentId}`)?.scrollIntoView?.({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [focusCommentId, known])

  if (read.failedWithoutData) return <>{read.nudge}</>
  if (!known) return <p className="text-small text-text-muted">Loading…</p>

  const me = user ? { userId: user.id, name: username ?? '' } : null
  const render = (text: string, named: readonly string[] = people.map(p => p.name)) => (
    <MarkdownMessage content={text} className="text-reading" embed={embed} moreRemarkPlugins={named.length ? [remarkMentions(named)] : undefined} />
  )
  const topics = keepOrder([...current, ...removed], kept.current ?? [])
  const linkedIn = (t: (typeof topics)[number]) => (focusCommentId && [t.comment, ...t.replies].some(c => c.id === focusCommentId) ? focusCommentId : null)
  return (
    <div>
      {read.nudge}
      <div className="pb-4">
        <TalkBox
          me={me} people={people} label="Start a new topic" heading="New topic" action="Comment" value={draft} onChange={setDraft} why={rights.whyNotComment} render={render} offered={offered}
          onSend={(text, mentions) => acts.add(text, mentions)}
          hint={seesWork && (
            <Tooltip label={WHAT_FOR} side="top" wrap>
              <button type="button" aria-label={WHAT_FOR} className={`flex size-6 items-center justify-center rounded-full text-text-muted hover:bg-surface-hover hover:text-text-primary max-sm:size-11 ${FOCUS_RING}`}>
                <CircleHelp size={13} aria-hidden />
              </button>
            </Tooltip>
          )}
        />
      </div>
      {topics.length > 0 ? (
        // A line between topics, in place of a card round each comment.
        <div className="divide-y divide-border *:py-5 *:first:pt-0 *:last:pb-0">
          {topics.map(t => (
            <Topic
              key={t.comment.id} topic={t} me={me} people={people} linked={linkedIn(t)} acts={acts} render={render} whyNot={rights.whyNotComment} admin={rights.admin}
              removed={removed.includes(t)} stayed={held.get(t.comment.id) === false && !!t.comment.resolvedAt} onHolds={onHolds}
              onMakeSubtask={rights.known && !rights.whyNotPlan ? setMaking : undefined}
            />
          ))}
        </div>
      ) : <EmptyState variant="inline" title="No comments yet." />}
      {acts.dialogs}
      {making !== null && (
        <CreateSubtask
          to={{ kind: 'parent', task }} project={places.find(p => p.id === task.project.id) ?? task.project} onClose={() => setMaking(null)}
          start={{ title: firstLine(making) ?? '', description: making, type: subtaskType(task.type) }}
          // The list it joins may be out of view.
          onMade={made => toast(`${made.key} created`)}
        />
      )}
    </div>
  )
}
