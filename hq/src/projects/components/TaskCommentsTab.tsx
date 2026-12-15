import { useCallback, useEffect, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useQuery, getTaskComments, getTaskMentionPeople } from 'wasp/client/operations'
import { useSocket, useSocketListener } from 'wasp/client/webSocket'
import { useAuth } from 'wasp/client/auth'
import { threadComments } from '@agenthix/ui/tasks'
import { EmptyState, FOCUS_RING, Tooltip } from '@agenthix/ui/primitives'
import { toast, useBackgroundRead } from '@agenthix/ui/attention'
import { MarkdownMessage, type MarkdownEmbedContext } from '../../shared/components/MarkdownMessage'
import { useSignedInPerson } from '../../shared/components/sidebar/useSignedInPerson'
import type { TaskRights } from '../../shared/hooks/useTaskRights'
import { useCommentDraft } from '../commentDraft'
import { firstLine } from './comments/firstLine'
import { CreateSubtask, type ParentTask } from '../planning/components/task/CreateSubtask'
import { subtaskType } from '../newTask/newTaskState'
import { useNewTaskPlaces } from '../pages/NewTaskInMenu'
import { remarkMentions } from './comments/mentions'
import { shownComments } from './comments/said'
import { TalkBox } from './comments/TalkBox'
import { Topic } from './comments/Topic'
import { useCommentActs } from './comments/useCommentActs'

const WHAT_FOR = 'For the task’s record: people and every run read it. To get something answered or done now, use Talk.'

/**
 * A task's comments, by topic (tasks.md T12 to T17): the open ones first, the newest on top, then those resolved, each a
 * line; at the end, where a new one is started. Whoever sees the task writes here. Read again as others write.
 */
export function TaskCommentsTab({ task, rights, seesWork = true, embed, focusCommentId = null, offered }: {
  task: ParentTask
  rights: TaskRights
  seesWork?: boolean
  embed?: MarkdownEmbedContext
  /** A comment to bring into view, from the address: a mention's link, Copy link, an Activity line. */
  focusCommentId?: string | null
  /** Changes when words are put in the new topic's box (a run's result, shared). */
  offered?: number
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

  useEffect(() => {
    if (isConnected && socket) socket.emit('subscribeToTask', task.id as never)
  }, [isConnected, socket, task.id])
  const readAgain = useCallback((c: { taskId?: string }) => { if (c.taskId === task.id) void refetch() }, [task.id, refetch])
  useSocketListener('taskCommentAdded', readAgain)
  useSocketListener('taskCommentChanged', readAgain)

  const comments = shownComments(data ?? [])
  const known = !!data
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
  const topics = threadComments(comments).reverse().sort((a, b) => Number(!!a.comment.resolvedAt) - Number(!!b.comment.resolvedAt))
  const linkedIn = (t: (typeof topics)[number]) => (focusCommentId && [t.comment, ...t.replies].some(c => c.id === focusCommentId) ? focusCommentId : null)
  return (
    <div>
      {read.nudge}
      {topics.length > 0 ? (
        <div className="divide-y divide-border-subtle border-b border-border-subtle">
          {topics.map(t => (
            <Topic
              key={t.comment.id} topic={t} me={me} people={people} linked={linkedIn(t)} acts={acts} render={render} whyNot={rights.whyNotComment} admin={rights.admin}
              onMakeSubtask={rights.known && !rights.whyNotPlan ? setMaking : undefined}
            />
          ))}
        </div>
      ) : <EmptyState variant="inline" title="No comments yet." />}
      <div className="pt-4">
        <TalkBox
          me={me} people={people} label="Start a new topic" action="Comment" value={draft} onChange={setDraft} why={rights.whyNotComment} render={render} offered={offered}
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
      {acts.dialogs}
      {making !== null && (
        <CreateSubtask
          parent={task} project={places.find(p => p.id === task.project.id) ?? task.project} onClose={() => setMaking(null)}
          start={{ title: firstLine(making) ?? '', description: making, type: subtaskType(task.type) }}
          // The list it joins may be out of view.
          onMade={made => toast(`${made.key} created`)}
        />
      )}
    </div>
  )
}
