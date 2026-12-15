import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery, getTaskComments } from 'wasp/client/operations'
import { TaskRunsTimeline, TaskTabs, type TaskTab } from '@agenthix/ui/tasks'
import type { MarkdownEmbedContext } from '../../shared/components/MarkdownMessage'
import { useTaskRuns } from '../pages/useTaskRuns'
import { TaskResultMarkdown } from './TaskResultMarkdown'
import { TaskWorkingFiles, useWorkingFileCount, type TaskFilesFacts } from './TaskWorkingFiles'
import { TaskCommentsTab } from './TaskCommentsTab'
import { shownComments } from './comments/said'
import { offerComment } from '../commentDraft'
import type { ParentTask } from '../planning/components/task/addTo'
import { TaskActivityTab } from './TaskActivityTab'
import type { TaskRights } from '../../shared/hooks/useTaskRights'

const TABS: TaskTab[] = ['comments', 'activity', 'runs', 'files']

export interface TaskRecordTask extends ParentTask {
  runState: string
  assignedAgent?: { name: string; avatarUrl?: string | null } | null
}

/**
 * The task page's tabs filled (tasks.md T2): Comments, Activity, Runs and Files, the open one kept in the address
 * (`?tab=runs&run=<id>` opens a run, as *See it in Runs* does; `?tab=comments&comment=<id>` a comment). Someone who
 * doesn't see the work has no Runs or Files. A path a run writes that names one of the task's files opens it.
 */
export function TaskRecordTabs({ task, rights, seesWork = true, embed, files }: {
  task: TaskRecordTask
  /** What the person may do here: comment, stop a run, add a file. */
  rights: TaskRights
  /** Whether they read its project's work: without it there are no Runs. */
  seesWork?: boolean
  embed?: MarkdownEmbedContext
  /** The task's own folder; a task of Your space has none, and no Files tab. */
  files?: TaskFilesFacts
}) {
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab') as TaskTab | null
  const tab = asked && TABS.includes(asked) ? asked : undefined
  const go = (next: TaskTab, extra: Record<string, string> = {}) => setParams(p => {
    const q = new URLSearchParams(p)
    q.set('tab', next)
    q.delete('run')
    q.delete('comment')
    for (const [k, v] of Object.entries(extra)) q.set(k, v)
    return q
  }, { replace: true })

  const { data: comments } = useQuery(getTaskComments, { taskId: task.id })
  const works = !rights.whyNotWork
  const [offered, setOffered] = useState(0)
  // The order of the comments, set when they were first read and kept across the tabs.
  const commentOrder = useRef<string[] | null>(null)
  // A run never comments: its result is put in the box for the person to read, change and post as theirs (T18, T19).
  const share = (result: string) => { offerComment(task.id, result); setOffered(n => n + 1); go('comments') }
  const runs = useTaskRuns(seesWork ? task : null, rights.whyNotWork)
  const commentCount = shownComments(comments ?? []).length
  const loc = files?.loc ?? null
  const fileCount = useWorkingFileCount(loc)
  const renderMarkdown = (p: { content: string; className?: string }) => (
    <TaskResultMarkdown content={p.content} className={p.className} embed={embed} loc={loc} />
  )

  return (
    <>
      <TaskTabs
        session={null}
        tab={tab}
        onTabChange={t => go(t)}
        noRuns={!seesWork}
        commentCount={commentCount}
        runCount={runs.runCount}
        fileCount={fileCount}
        files={loc && files ? <TaskWorkingFiles loc={loc} selected={files.selected} onOpen={files.onOpen} mayWork={works} /> : undefined}
        comments={
          <TaskCommentsTab
            task={task} rights={rights} seesWork={seesWork} embed={embed} focusCommentId={params.get('comment')} offered={offered} order={commentOrder}
          />
        }
        runs={!seesWork ? undefined : (
          // On the task's page an opened run answers nothing: a request is answered in Now and Run again is at the top of the Details,
          // so each action has one place and the page one filled button.
          <TaskRunsTimeline {...runs.timeline} openRunId={params.get('run')} renderMarkdown={renderMarkdown} recordActions={undefined} onShareResult={rights.whyNotComment ? undefined : share}
            approvalWaitingFor={works ? 'Answer it in Now, above' : runs.timeline.approvalWaitingFor}
          />
        )}
        activity={
          <TaskActivityTab
            taskId={task.id} projectId={task.project.id}
            onOpen={o => (o.tab === 'runs' ? go('runs', { run: o.runId }) : go('comments', { comment: o.commentId }))}
          />
        }
      />
      {runs.dialog}
    </>
  )
}
