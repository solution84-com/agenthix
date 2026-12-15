import { useEffect, useRef, useState } from 'react'
import type { ExecutionState, TaskState } from '@agenthix/core'
import { useNavigate, useSearchParams } from 'react-router'
import {
  useQuery, useAction, getTaskByKey, getSessionPendingManifest, archiveTask, unarchiveTask, deleteTask,
  setTaskSchedule, clearTaskSchedule,
} from 'wasp/client/operations'
import { TaskInTool, OverflowMenu, TasksViewHeader, runNeedsPerson, runWaitText } from '@agenthix/ui/tasks'
import { copyText, COPY_FAILED_WORDS } from '@agenthix/ui/primitives'
import { toast, useBackgroundRead } from '@agenthix/ui/attention'
import type { PendingManifestData } from '@agenthix/ui/sessions'
import { useTaskDetail } from '../hooks/useTaskDetail'
import { taskEmbed } from '../components/taskEmbed'
import { TaskRecordTabs } from '../components/TaskRecordTabs'
import { EpicTasks } from '../components/TaskEpic'
import { isManifestApprovalComment } from '../components/ManifestApprovalComment'
import { TaskFactsPanel, type TaskChange } from '../components/TaskFactsPanel'
import { TaskWaiting } from '../components/TaskWaiting'
import { TaskReworded } from '../components/TaskReworded'
import type { TaskReworded as Reworded } from '../taskWords'

type Shown = { title: string; description: string | null; reworded?: Reworded | null }
import { useRunPeople } from '../components/useRunPeople'
import { TaskThreadSection, useTalkAboutTask } from '../components/TaskThreadSection'
import { TaskHeader } from '../components/TaskHeader'
import { TaskNow } from '../components/TaskNow'
import { TaskAgentAsks } from '../components/agentAsks/TaskAgentAsks'
import { NowOrAsks } from '../components/agentAsks/NowOrAsks'
import { waitsForAnswer } from '../components/agentAsks/agentAskWords'
import { useTaskSteer } from '../components/TaskSteer'
import { TaskDescriptionField } from '../components/TaskTextFields'
import { TaskTitleRow } from '../components/TaskTitleRow'
import { TaskDeleteDialog, TaskGone } from '../components/TaskDeleteDialog'
import { EpicPage, useEpicPage } from '../components/TaskEpicPage'
import { useTaskHelp } from '../components/TaskHelp'
import { taskPageMenu } from '../components/taskPageMenu'
import { useTaskPlace } from '../components/TaskPlacement'
import { usePlaceOwnTalk } from '../../places/placeCrumb'
import {
  taskPrimary, taskPhoneActions, taskDetailsSummary, ASSIGN_AN_AGENT_FIRST, type TaskPageActionsInput,
} from '../components/TaskPageActions'
import { TaskRunAtDialog } from '../components/TaskRunAt'
import { useTaskSprintName } from '../components/TaskSprintFact'
import { usePhoneActions, type PhoneAction } from '../../shared/layouts/phoneActions'
import {
  taskPageWords, headerButton, nowKind, latestRun, runCountOf, tasksListPath, type PageRun,
} from '../components/taskPageState'
import { useAttention } from '../../shared/components/AttentionDialog'
import { useTaskFileViewer } from '../components/useTaskFileViewer'
import { TaskResultMarkdown } from '../components/TaskResultMarkdown'
import { heldTaskNotice, lostAccessRunNotice } from './taskHeldNotice'
import { useMayWork, useWhyNotWork } from '../../shared/hooks/useMayWork'
import { isEpicTask } from '../components/taskKind'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import { pressFailureWords } from '../../shared/failureWords'

interface TaskView {
  id: string
  typeId?: string | null
  columnId?: string | null
  state?: TaskState
  parent?: { id?: string; key?: string; name: string } | null
  sprintId?: string | null
  boardId?: string | null
  planFinish?: string | Date | null
  scheduleAt?: string | Date | null
  title: string
  description: string | null
  /** Null to someone who doesn't see the project's work, to whom the page draws nothing of a run. */
  runState: string
  runStateReason: string | null
  executionState?: ExecutionState
  result: string | null
  type?: { kind: string } | null
  archived?: boolean
  priority: string
  planStart?: string | Date | null
  runWait: Parameters<typeof runWaitText>[0]
  assignedAgentId: string | null
  assignedAgent: { name: string } | null
  column: string | null
  projectId: string
  onBehalfOfUserId?: string | null
  runOnBehalfOfUserId?: string | null
}

/**
 * A task's page (T0, T9, T10), the same inside the Tasks tool and on its own: the header kept in view, the title and
 * description edited in place, Now, the tabs, and the Details beside them. An epic shows its progress and its tasks.
 */
export function TaskInToolView({ taskKey, focusWaiting, backLabel, onBack, onGone, onOpenSession }: {
  taskKey: string
  focusWaiting: boolean
  /** What the way back is called; "Tasks" where it is not given. */
  backLabel?: string
  /** Absent on the task's own page, where the screen bar's breadcrumb is the way back. */
  onBack?: () => void
  /** Where to go when the task is archived or deleted, and from a task that is gone. */
  onGone: () => void
  onOpenSession: () => void
}) {
  const [, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { data: byKey, isLoading, error, refetch: refetchTask, dataUpdatedAt } = useQuery(getTaskByKey, { taskKey }, { retry: retryUnlessDenied })
  // Not found (or not this person's to see) is the gone page; any other failure is a read that can be tried again.
  const status = (error as { statusCode?: number } | null)?.statusCode
  const readFailed = !!error && status !== 404 && status !== 400 && status !== 403
  const read = useBackgroundRead({ data: byKey, error: readFailed ? error : null, dataUpdatedAt, refetch: refetchTask }, { what: taskKey })
  // To a Viewer, a Planner or someone the project is only open to, the page is the plan and its comments (tasks.md T5).
  const seesWork = byKey?.project?.seesWork !== false
  const workOf = seesWork ? byKey?.id ?? '' : ''
  const detail = useTaskDetail(byKey?.id, seesWork, byKey as Shown | undefined)
  const task = detail.task as TaskView | null | undefined
  const session = detail.taskSession as { id: string; AgentRun?: unknown[] } | null | undefined
  const blocked = task ? runNeedsPerson(task.runState) : false
  const { data: pendingData, refetch: refetchPending } = useQuery(
    getSessionPendingManifest, session ? { sessionId: session.id } : undefined, { enabled: !!session && blocked },
  )
  const pending = (blocked ? pendingData ?? null : null) as PendingManifestData | null
  const archiveFn = useAction(archiveTask)
  const unarchiveFn = useAction(unarchiveTask)
  const deleteFn = useAction(deleteTask)
  const runAtFn = useAction(setTaskSchedule)
  const clearRunAtFn = useAction(clearTaskSchedule)
  const [runAtOpen, setRunAtOpen] = useState(false)
  const canChange = useMayWork(byKey?.projectId)
  const whyNot = useWhyNotWork(byKey?.projectId)
  const attention = useAttention()
  const help = useTaskHelp(workOf, taskKey, attention.show)
  const talk = useTalkAboutTask(workOf, taskKey)
  // Its header has Talk about this task, so the place's screen bar leaves its own out.
  usePlaceOwnTalk(!!task)
  const epic = useEpicPage(task && isEpicTask(task) ? task : null, byKey?.project?.key ?? taskKey.split('-')[0])
  const runs = (detail.taskRuns ?? null) as PageRun[] | null
  const place = useTaskPlace(task)
  const taskProject = (byKey as { project?: { id: string; personalSpace?: boolean | null } } | undefined)?.project
  const taskFiles = useTaskFileViewer(task?.id ?? '', taskKey, taskProject)
  // Whether a shell's phone top bar is there to hold the actions; they are published below, once they are known.
  const actionsInTopBar = usePhoneActions(null)
  const sprint = useTaskSprintName(task)
  // Someone else's run: whose it stays, and who was told of its request.
  const runPeople = useRunPeople(task)
  const steer = useTaskSteer({
    taskId: task?.id ?? '', going: !!task && !isEpicTask(task) && task.runState === 'RUN_ACTIVE', agentName: task?.assignedAgent?.name ?? 'the agent',
    startedBy: runPeople.startedBy, show: attention.show,
  })
  const [deleting, setDeleting] = useState<'asked' | 'busy' | null>(null)
  const [deleted, setDeleted] = useState(false)
  const nowRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<HTMLDivElement>(null)
  const now = new Date()

  const liveCount = detail.liveComments.length
  const { refetchComments } = detail
  useEffect(() => { if (liveCount > 0) void refetchComments() }, [liveCount, refetchComments])
  useEffect(() => {
    if (focusWaiting && task) nowRef.current?.scrollIntoView?.({ block: 'start' })
  }, [focusWaiting, task?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Stop's outcome is the task's new state; only a failure asks for attention.
  const { stopNotice, handleStopTask } = detail
  useEffect(() => {
    if (stopNotice?.kind === 'error') attention.show({ title: 'The task wasn’t stopped', text: stopNotice.text, retry: () => void handleStopTask() })
  }, [stopNotice]) // eslint-disable-line react-hooks/exhaustive-deps

  const backToList = () => (onBack ? onBack() : navigate(tasksListPath(taskKey)))
  if (read.failedWithoutData) return <div className="px-4 py-4">{read.nudge}{attention.dialog}</div>
  if (deleted || (!!error && !readFailed) || (!isLoading && !byKey) || (byKey && task === null && !detail.taskLoading)) {
    return (
      <div>
        {onBack && <TasksViewHeader back={backLabel ?? 'Tasks'} onBack={onBack} />}
        <TaskGone onBack={backToList} />
      </div>
    )
  }
  // While it loads, the header keeps its place, so the page does not jump when the task arrives.
  if (!task) {
    return (
      <div aria-busy="true">
        <TaskHeader taskKey={taskKey} keyInTopBar={!onBack} loading />
        <p className="px-6 py-4 text-small text-text-muted max-sm:px-3">Loading the task…</p>
      </div>
    )
  }

  const change: TaskChange = (what, work) => {
    void work().then(() => detail.refetchTask(), (e: unknown) => attention.show({
      title: `${what} wasn’t changed`,
      text: `${pressFailureWords(e, 'That did not work.')} Nothing was changed.`,
      retry: () => change(what, work),
    }))
  }
  const latest = latestRun(runs)
  const words = taskPageWords(task, { hasPendingApproval: !!pending, readOnly: !canChange, runs, now })
  const button = headerButton(words, task)
  const reworded = (byKey as { reworded?: Reworded | null } | undefined)?.reworded
  const lostAccess = lostAccessRunNotice(task)
  const project = (byKey as { project?: { id: string; key: string; name: string; personalSpace?: boolean; personalOwnerId?: string | null } }).project
  const files = taskFiles
  const embed = taskEmbed(byKey?.projectId, task.id, { key: taskKey, personalSpace: project?.personalSpace, personalOwnerId: project?.personalOwnerId, openers: files.openers })
  const comments = detail.taskComments.filter(c => !isManifestApprovalComment(c.content))
  const seeRuns = () => {
    setParams(p => { const q = new URLSearchParams(p); q.set('tab', 'runs'); q.delete('comment'); return q }, { replace: true })
    tabsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  const refresh = () => { void refetchPending(); void detail.refetchTask(); void detail.refetchRuns() }

  const start = () => change('The task', async () => { await detail.handleStartTask(); void detail.refetchRuns() })
  const stop = () => void detail.handleStopTask()

  const remove = async () => {
    setDeleting('busy')
    try {
      await deleteFn({ taskId: task.id })
      setDeleting(null)
      setDeleted(true)
      onGone()
    } catch (e) {
      setDeleting('asked')
      attention.show({ title: `${taskKey} wasn’t deleted`, text: `${pressFailureWords(e, 'That did not work.')} Nothing was changed.`, retry: () => void remove() })
    }
  }
  const archive = () => change('The task', async () => { setDeleting(null); await archiveFn({ taskId: task.id }); onGone() })
  const talkLabel = isEpicTask(task) ? 'Talk about this epic' : 'Talk about this task'
  const menuItems = taskPageMenu(
    { canChange, archived: !!task.archived, runAgain: words.kind === 'done' && !isEpicTask(task), first: !place.moveToTop, last: !place.moveToBottom },
    {
      moveToTop: () => change('The order', () => place.moveToTop?.() ?? Promise.resolve()),
      moveToBottom: () => change('The order', () => place.moveToBottom?.() ?? Promise.resolve()),
      copyLink: () => void copyText(`${window.location.origin}/tasks/${taskKey}`).then(ok => { if (ok) toast('Link copied'); else attention.show({ text: COPY_FAILED_WORDS }) }),
      archive,
      unarchive: () => change('The task', () => unarchiveFn({ taskId: task.id })),
      runAgain: start,
      askDelete: () => setDeleting('asked'),
    },
  )
  // Below sm, where no top bar holds them, the header has no room for Talk: it is the first of ⋯.
  const menu = [
    ...(talk && !actionsInTopBar ? [{ label: talkLabel, onSelect: talk.open, disabledReason: talk.refusal ?? undefined, phoneOnly: true }] : []),
    ...menuItems,
  ]

  // A Viewer sees the button greyed, with why; a task with no agent says to assign one first.
  const viewer = !canChange ? whyNot : undefined
  const actions: TaskPageActionsInput = {
    isEpic: isEpicTask(task),
    // A run that lost its access is not run again from here: Now says why.
    button: !seesWork || (lostAccess && button !== 'stop') ? null : button,
    refusal: viewer ?? (!isEpicTask(task) && !task.assignedAgentId ? ASSIGN_AN_AGENT_FIRST : undefined),
    stopRefusal: viewer,
    busy: detail.actionBusy,
    requestShown: !!pending,
    talk: talk ? { label: talkLabel, open: talk.open, refusal: talk.refusal ?? undefined } : null,
    steer: steer.open ? { button: steer.button, open: steer.open, boxOpen: steer.boxOpen } : null,
    menu: menuItems,
    on: {
      runNow: start, runAt: () => setRunAtOpen(true), stop,
      review: () => nowRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }),
      addTask: () => navigate(epic.addHref),
    },
  }
  const runWords = words.text
  return (
    <>
      <PublishPhoneActions actions={taskPhoneActions(actions)} />
      {read.nudge && <div className="px-6 max-sm:px-3">{read.nudge}</div>}
      <TaskInTool
        onBack={onBack} backLabel={backLabel}
        header={
          <TaskHeader
            taskKey={taskKey}
            keyInTopBar={!onBack}
            actionsInTopBar={actionsInTopBar}
            type={place.type ? {
              name: place.type.name, choices: place.typeChoices,
              onChoose: canChange ? id => change('The type', () => place.setType(id)) : undefined,
            } : null}
            column={place.column ? {
              name: place.column.name, choices: place.columnChoices,
              onChoose: canChange ? id => change('The status', () => place.setColumn(id)) : undefined,
            } : null}
            agent={seesWork && !isEpicTask(task) && task.assignedAgent ? { name: task.assignedAgent.name, state: task.executionState, words: runWords } : null}
            note={isEpicTask(task) ? 'never run' : undefined}
            talk={seesWork && <TaskThreadSection taskId={task.id} taskKey={taskKey} label={isEpicTask(task) ? 'Talk about this epic' : undefined} />}
            primary={taskPrimary(actions)}
            menu={<OverflowMenu items={menu} />}
          />
        }
        title={<TaskTitleRow taskId={task.id} title={task.title} readOnly={!canChange} onSave={detail.handleSaveTitle} />}
        description={
          <div className="space-y-6">
            <TaskDescriptionField value={task.description ?? ''} readOnly={!canChange} embed={embed} onSave={detail.handleSaveDescription} help={help} />
          </div>
        }
        now={
          <div ref={nowRef} className="scroll-mt-14">
            {steer.box}
            {isEpicTask(task) ? <EpicPage.Progress epic={epic} now={now} /> : seesWork && (
              <div className="space-y-3">
              {reworded && <TaskReworded taskId={task.id} reworded={reworded} held={words.kind === 'unread'} readOnly={!canChange} change={change} />}
              <NowOrAsks task={task} now={words.kind === 'unread' ? null : <TaskNow
                kind={nowKind(words, task, latest)} words={words} latest={latest} result={task.result}
                agentName={task.assignedAgent?.name ?? null} now={now} readOnly={!canChange} busy={detail.actionBusy} startedBy={runPeople.startedBy}
                waitText={heldTaskNotice(task) ?? runWaitText(task.runWait)}
                noRetryReason={lostAccess}
                approval={
                  <TaskWaiting
                    session={session ? { id: session.id, agentName: task.assignedAgent?.name ?? 'Agent', runCount: runCountOf(runs) } : null}
                    pending={pending} onOpenSession={onOpenSession} onSettled={refresh} readOnly={!canChange} runPerson={runPeople.notified}
                  />
                }
                onDismiss={() => change('The run', () => detail.handleDismissRun())}
                onSeeRun={seeRuns}
                renderMarkdown={text => <TaskResultMarkdown content={text} className="text-reading" embed={embed} loc={files.working.loc} />}
              />} asks={
                <TaskAgentAsks taskId={task.id} projectKey={project?.key ?? taskKey.split('-')[0]} version={`${task.runState}|${task.runStateReason ?? ''}`} waiting={waitsForAnswer(task)} onChanged={refresh}
                  agentName={task.assignedAgent?.name ?? 'The agent'} onStopWaiting={canChange ? () => detail.handleDismissRun() : undefined} />
              } />
              </div>
            )}
          </div>
        }
        tabs={
          <div ref={tabsRef} className="scroll-mt-14">
            <TaskRecordTabs
              task={{ ...task, key: taskKey, projectId: byKey?.projectId }} canChange={canChange} embed={embed} files={seesWork ? files.working : undefined} seesWork={seesWork}
              tasks={isEpicTask(task) ? { count: epic.tasks.length, content: <EpicTasks parentId={task.id} projectId={task.projectId} now={now} /> } : undefined}
            />
          </div>
        }
        details={
          <TaskFactsPanel
            detail={detail} place={place} change={change} canChange={canChange} seesWork={seesWork}
            onRunAt={isEpicTask(task) ? undefined : () => setRunAtOpen(true)}
          />
        }
        detailsSummary={taskDetailsSummary(task, sprint, now)}
      />
      <TaskRunAtDialog
        open={runAtOpen} at={task.scheduleAt} onClose={() => setRunAtOpen(false)}
        onSave={at => change('The start time', () => runAtFn({ taskId: task.id, at }))}
        onClear={() => change('The start time', () => clearRunAtFn({ taskId: task.id }))}
      />
      <TaskDeleteDialog
        open={deleting !== null} busy={deleting === 'busy'} taskKey={taskKey} title={task.title}
        comments={comments.length} runs={runCountOf(runs)} conversation={!!help?.hasConversation}
        onCancel={() => setDeleting(null)} onArchive={archive} onDelete={() => void remove()}
      />
      {attention.dialog}
    </>
  )
}

/** Puts the page's actions behind the phone top bar's ⋯ once they are known. */
function PublishPhoneActions({ actions }: { actions: PhoneAction[] }) {
  usePhoneActions(actions)
  return null
}
