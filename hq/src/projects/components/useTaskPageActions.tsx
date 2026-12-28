import { useState, type ReactNode } from 'react'
import { useAction, archiveTask, clearTaskSchedule, deleteTask, setTaskSchedule, unarchiveTask } from 'wasp/client/operations'
import { toast } from '@agenthix/ui/attention'
import { copyText, COPY_FAILED_WORDS } from '@agenthix/ui/primitives'
import { OverflowMenu } from '@agenthix/ui/tasks'
import type { Attention } from '../../shared/components/AttentionDialog'
import type { PhoneAction } from '../../shared/layouts/phoneActions'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'
import type { TaskRights } from '../../shared/hooks/useTaskRights'
import type { useTaskDetail } from '../hooks/useTaskDetail'
import { CONNECTED_AGENT_HAS_IT } from '../connectedAgentWords'
import { lostAccessRunNotice } from '../pages/taskHeldNotice'
import type { TaskChange } from './TaskFactsPanel'
import { TaskDeleteDialog } from './TaskDeleteDialog'
import type { TaskPlace } from './TaskPlacement'
import { ASSIGN_AN_AGENT_FIRST, taskPhoneActions, taskPrimary, type TaskPageActionsInput } from './TaskPageActions'
import { TaskRunAtDialog } from './TaskRunAt'
import type { TaskSteer } from './TaskSteer'
import { TALK_ABOUT_TASK, TaskThreadSection, useTalkAboutTask } from './TaskThreadSection'
import { taskPageMenu } from './taskPageMenu'
import { headerButton, runCountOf, type PageRun, type taskPageWords } from './taskPageState'
import type { TaskView } from './taskView'

export interface TaskPageActions {
  /** At the top of the Details, kept in view as the page scrolls. */
  panel: ReactNode
  /** The same behind the phone top bar's ⋯. */
  phone: PhoneAction[]
  openRunAt: () => void
  /** Run at… and Delete, while open. */
  dialogs: ReactNode
  deleted: boolean
}

/**
 * What can be done with a task (tasks.md T1, T1a): Run ▾ or what the state of its run gives in its place, Talk, and ⋯.
 * Someone who doesn't see the work has ⋯ alone, and a Viewer only Copy link in it. Null while the task is read.
 */
export function useTaskPageActions({ task, taskKey, detail, place, rights, seesWork, words, runs, requestShown, steer, comments, hasConversation, change, show, onReview, onGone }: {
  task: TaskView | null | undefined
  taskKey: string
  detail: ReturnType<typeof useTaskDetail>
  place: TaskPlace
  rights: TaskRights
  seesWork: boolean
  words: ReturnType<typeof taskPageWords> | null
  runs: PageRun[] | null
  /** A request's card is on the page, with its own filled Approve. */
  requestShown: boolean
  steer: TaskSteer
  /** How many comments go with it when it is deleted. */
  comments: number
  hasConversation: boolean
  change: TaskChange
  show: (a: Attention) => void
  onReview: () => void
  onGone: () => void
}): TaskPageActions | null {
  const archiveFn = useAction(archiveTask), unarchiveFn = useAction(unarchiveTask), deleteFn = useAction(deleteTask)
  const runAtFn = useAction(setTaskSchedule), clearRunAtFn = useAction(clearTaskSchedule)
  const [runAtOpen, setRunAtOpen] = useState(false)
  const [deleting, setDeleting] = useState<'asked' | 'busy' | null>(null)
  const [deleted, setDeleted] = useState(false)
  const talk = useTalkAboutTask(seesWork ? task?.id ?? '' : '', taskKey)
  if (!task || !words) return null

  const start = () => change('The task', async () => { await detail.handleStartTask(); void detail.refetchRuns() })
  const remove = async () => {
    setDeleting('busy')
    try {
      await deleteFn({ taskId: task.id })
      setDeleting(null)
      setDeleted(true)
      onGone()
    } catch (e) {
      setDeleting('asked')
      show({ title: `${taskKey} wasn’t deleted`, text: pressFailureAnd(e, 'That did not work.'), ...tryAgain(e, () => void remove()) })
    }
  }
  const archive = () => change('The task', async () => { setDeleting(null); await archiveFn({ taskId: task.id }); onGone() })
  const menu = taskPageMenu(
    { canChange: !rights.whyNotPlan, archived: !!task.archived, runAgain: seesWork && !rights.whyNotWork && words.kind === 'done', first: !place.moveToTop, last: !place.moveToBottom },
    {
      moveToTop: () => change('The order', () => place.moveToTop?.() ?? Promise.resolve()),
      moveToBottom: () => change('The order', () => place.moveToBottom?.() ?? Promise.resolve()),
      copyLink: () => void copyText(`${window.location.origin}/tasks/${taskKey}`).then(ok => { if (ok) toast('Link copied'); else show({ text: COPY_FAILED_WORDS }) }),
      archive,
      unarchive: () => change('The task', () => unarchiveFn({ taskId: task.id })),
      runAgain: start,
      askDelete: () => setDeleting('asked'),
    },
  )
  const button = headerButton(words, task)
  const actions: TaskPageActionsInput = {
    // A run that lost its access is not run again from here: Now says why. Where they may not work, as in a closed
    // project, nothing to run, stop or talk about is offered: the line at the top of the details says why (tasks.md T5b).
    button: !seesWork || rights.whyNotWork || (lostAccessRunNotice(task) && button !== 'stop') ? null : button,
    refusal: task.assignedAgentId ? undefined : task.connectedAgent ? CONNECTED_AGENT_HAS_IT : ASSIGN_AN_AGENT_FIRST,
    busy: detail.actionBusy,
    requestShown,
    talk: talk && !rights.whyNotWork ? { label: TALK_ABOUT_TASK, open: talk.open, refusal: talk.refusal ?? undefined } : null,
    steer: steer.open ? { button: steer.button, open: steer.open, boxOpen: steer.boxOpen } : null,
    menu,
    on: { runNow: start, runAt: () => setRunAtOpen(true), stop: () => void detail.handleStopTask(), review: onReview },
  }
  return {
    panel: (
      <div className="flex items-center justify-end gap-2">
        {taskPrimary(actions)}
        {seesWork && !rights.whyNotWork && <TaskThreadSection taskId={task.id} taskKey={taskKey} />}
        <OverflowMenu items={menu} />
      </div>
    ),
    phone: taskPhoneActions(actions),
    openRunAt: () => setRunAtOpen(true),
    deleted,
    dialogs: (
      <>
        <TaskRunAtDialog
          open={runAtOpen} at={task.scheduleAt} onClose={() => setRunAtOpen(false)}
          onSave={at => change('The start time', () => runAtFn({ taskId: task.id, at }))}
          onClear={() => change('The start time', () => clearRunAtFn({ taskId: task.id }))}
        />
        <TaskDeleteDialog
          open={deleting !== null} busy={deleting === 'busy'} taskKey={taskKey} title={task.title}
          comments={comments} files={seesWork} runs={runCountOf(runs)} conversation={hasConversation}
          onCancel={() => setDeleting(null)} onArchive={archive} onDelete={() => void remove()}
        />
      </>
    ),
  }
}
