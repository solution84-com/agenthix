import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useQuery, getTaskByKey, getSessionPendingManifest, getSubtasks } from 'wasp/client/operations'
import { TaskInTool, TasksViewHeader, runNeedsPerson } from '@agenthix/ui/tasks'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { PendingManifestData } from '@agenthix/ui/sessions'
import { useTaskDetail } from '../hooks/useTaskDetail'
import { taskEmbed } from '../components/taskEmbed'
import { TaskRecordTabs } from '../components/TaskRecordTabs'
import { isManifestApprovalComment } from '../components/comments/said'
import { TaskFactsPanel, type TaskChange } from '../components/TaskFactsPanel'
import { TaskNowSection } from '../components/TaskNowSection'
import { TaskQuestions } from '../../questions/components/TaskQuestions'
import { RoleLine } from '../components/RoleLine'
import type { TaskReworded as Reworded } from '../taskWords'
import type { NewOwner } from '../queries'
import type { TaskCreator } from '../taskCreator'
import type { TaskSubtasks } from '../planning/subtasks'
import { Subtasks } from '../planning/components/task/Subtasks'
import { TaskMarks } from '../planning/components/task/TaskMarks'
import { useLivePlan } from '../planning/components/useLivePlan'
import { useRunPeople } from '../components/useRunPeople'
import { CommentDraftsKept } from '../components/comments/CommentDraftsKept'
import { useTaskSteer } from '../components/TaskSteer'
import { TaskDescriptionField } from '../components/TaskTextFields'
import { useDescriptionEdit, writtenBy } from '../components/useDescriptionEdit'
import { useAuth } from 'wasp/client/auth'
import { TaskTitleRow } from '../components/TaskTitleRow'
import { TaskGone } from '../components/TaskDeleteDialog'
import { MilestoneOrGone } from '../components/MilestoneOrGone'
import { useTaskHelp } from '../components/TaskHelp'
import { useTaskPlace } from '../components/TaskPlacement'
import { useTaskPageActions } from '../components/useTaskPageActions'
import { usePlaceOwnTalk } from '../../places/placeCrumb'
import { taskDetailsSummary } from '../components/TaskPageActions'
import { useTaskSprintName } from '../components/TaskSprintFact'
import { usePhoneActions, type PhoneAction } from '../../shared/layouts/phoneActions'
import { taskPageWords, latestRun, tasksListPath, type PageRun } from '../components/taskPageState'
import type { TaskView } from '../components/taskView'
import { useAttention } from '../../shared/components/AttentionDialog'
import { useTaskFileViewer } from '../components/useTaskFileViewer'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'
import { KeptWords, WordsKept } from '../../shared/keptWords/KeptWords'

type Shown = { title: string; description: string | null; reworded?: Reworded | null; newOwner?: NewOwner | null; createdBy?: TaskCreator | null }
type PageProject = { id: string; key: string; name: string; personalSpace?: boolean; personalOwnerId?: string | null; seesWork?: boolean }

/**
 * A task's page, the same for every type (tasks.md T1 to T5), inside the Tasks tool and on its own: the title and
 * description edited in place, Now, its Progress and subtasks, the tabs, and the Details beside them with what can be
 * done at their top.
 */
export function TaskInToolView(p: TaskInToolViewProps) {
  return <WordsKept key={p.taskKey}><ShownTask {...p} /></WordsKept>
}

interface TaskInToolViewProps {
  taskKey: string
  focusWaiting: boolean
  /** What the way back is called; "Tasks" where it is not given. */
  backLabel?: string
  /** Absent on the task's own page, where the screen bar's breadcrumb is the way back. */
  onBack?: () => void
  /** Where to go when the task is archived or deleted. */
  onGone: () => void
  /** Told when no task the person can see has this key. */
  onMissing?: () => void
  onOpenSession: () => void
}

function ShownTask({ taskKey, focusWaiting, backLabel, onBack, onGone, onMissing, onOpenSession }: TaskInToolViewProps) {
  const [, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { data: byKey, isLoading, error, refetch: refetchByKey, dataUpdatedAt } = useQuery(getTaskByKey, { taskKey }, { retry: retryUnlessDenied })
  // Not found (or not this person's to see) is the gone page; any other failure is a read that can be tried again.
  const status = (error as { statusCode?: number } | null)?.statusCode
  const readFailed = !!error && status !== 404 && status !== 400 && status !== 403
  const read = useBackgroundRead({ data: byKey, error: readFailed ? error : null, dataUpdatedAt, refetch: refetchByKey }, { what: taskKey })
  const project = (byKey as { project?: PageProject } | undefined)?.project
  const shown = byKey as Shown | undefined
  // To a Viewer, a Planner or someone the project is only open to, the page is the plan and its comments (tasks.md T5).
  const seesWork = project?.seesWork !== false
  const detail = useTaskDetail(byKey?.id, seesWork, shown)
  const task = detail.task as TaskView | null | undefined
  const session = detail.taskSession as { id: string } | null | undefined
  const blocked = task ? runNeedsPerson(task.runState) : false
  const { data: pendingData, refetch: refetchPending } = useQuery(
    getSessionPendingManifest, session ? { sessionId: session.id } : undefined, { enabled: !!session && blocked },
  )
  const pending = (blocked ? pendingData ?? null : null) as PendingManifestData | null
  const planQuery = useQuery(getSubtasks, byKey ? { taskId: byKey.id } : undefined, { enabled: !!byKey, retry: retryUnlessDenied })
  const plan = planQuery.data as TaskSubtasks | undefined
  const planRead = useBackgroundRead(planQuery, { what: 'Its subtasks' })
  const rights = useTaskRights(byKey?.projectId)
  const attention = useAttention()
  const described = useDescriptionEdit(byKey?.id)
  const { data: user } = useAuth()
  const help = useTaskHelp(seesWork ? byKey?.id ?? '' : '', taskKey, attention.show)
  // Talk is at the top of its Details, so the place's screen bar leaves its own out.
  usePlaceOwnTalk(!!task)
  const runs = (detail.taskRuns ?? null) as PageRun[] | null
  const place = useTaskPlace(task)
  const files = useTaskFileViewer(task?.id ?? '', taskKey, project)
  const sprint = useTaskSprintName(task)
  // Someone else's run: whose it stays, and who was told of its request.
  const runPeople = useRunPeople(task)
  const steer = useTaskSteer({
    taskId: task?.id ?? '', going: !!task && task.runState === 'RUN_ACTIVE', agentName: task?.assignedAgent?.name ?? 'the agent',
    startedBy: runPeople.startedBy, show: attention.show,
  })
  const nowRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<HTMLDivElement>(null)
  const now = new Date()

  const readAgain = () => { void refetchByKey(); void detail.refetchTask(); void planQuery.refetch(); described.readAgain() }
  useLivePlan([byKey?.projectId, ...(plan?.subtasks ?? []).map(t => t.project.id)], readAgain)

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

  const change: TaskChange = (what, work) => {
    void work().then(() => detail.refetchTask(), (e: unknown) => attention.show({
      title: `${what} wasn’t changed`,
      text: pressFailureAnd(e, 'That did not work.'),
      ...tryAgain(e, () => change(what, work)),
    }))
  }
  const words = task ? taskPageWords(task, { hasPendingApproval: !!pending, readOnly: !!rights.whyNotWork, runs, now }) : null
  const actions = useTaskPageActions({
    task, taskKey, detail, place, rights, seesWork, words, runs, requestShown: !!pending, steer, change, show: attention.show, onGone,
    comments: detail.taskComments.filter(c => !isManifestApprovalComment(c.content)).length, hasConversation: !!help?.hasConversation,
    onReview: () => nowRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }),
  })

  const backRow = onBack && <TasksViewHeader back={backLabel ?? 'Tasks'} onBack={onBack} title={taskKey} />
  if (read.failedWithoutData) return <div className="px-4 py-4">{read.nudge}{attention.dialog}</div>
  if (actions?.deleted || (!!error && !readFailed) || (!isLoading && !byKey) || (byKey && task === null && !detail.taskLoading)) {
    const toTasks = () => (onBack ? onBack() : navigate(tasksListPath(taskKey)))
    return <div>{backRow}{actions?.deleted ? <TaskGone onBack={toTasks} /> : <><MilestoneOrGone taskKey={taskKey} onMissing={onMissing} /><KeptWords /></>}</div>
  }
  if (!task || !project || !words || !actions) {
    return <div aria-busy="true">{backRow}<p className="px-6 py-4 text-small text-text-muted max-sm:px-3">Loading the task…</p></div>
  }

  const embed = taskEmbed(byKey?.projectId, task.id, { key: taskKey, personalSpace: project.personalSpace, personalOwnerId: project.personalOwnerId, seesWork, openers: files.openers })
  const here = { id: task.id, key: taskKey, title: task.title, type: task.type ?? null, project: { id: project.id, key: project.key, name: project.name } }
  const seeRuns = () => {
    setParams(p => { const q = new URLSearchParams(p); q.set('tab', 'runs'); q.delete('comment'); return q }, { replace: true })
    tabsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  const onSettled = () => { void refetchPending(); void detail.refetchTask(); void detail.refetchRuns() }
  return (
    <>
      <PublishPhoneActions actions={actions.phone} />
      <CommentDraftsKept taskId={task.id} />
      {read.nudge && <div className="px-6 max-sm:px-3">{read.nudge}</div>}
      <TaskInTool
        onBack={onBack} backLabel={backLabel} headerTitle={taskKey}
        actions={actions.panel}
        title={(
          <>
            <TaskTitleRow taskId={task.id} title={task.title} readOnly={!!rights.whyNotPlan} onSave={detail.handleSaveTitle} />
            <TaskMarks type={task.type} taskKey={taskKey} atRisk={plan?.atRisk} />
          </>
        )}
        description={(
          <TaskDescriptionField
            value={task.description ?? ''} readOnly={!!rights.whyNotPlan} embed={embed} help={help} reminder={`${task.title} · ${taskKey}`}
            edited={described.edited ?? writtenBy(byKey?.createdAt, shown?.createdBy, user?.id)}
            onSave={v => detail.handleSaveDescription(v).then(described.readAgain)}
          />
        )}
        now={
          <>
            {/* A message half written outlasts the run, and the right to see it. */}
            {!seesWork && steer.box}
            {/* With nothing to say it takes no room. What its runs asked other agents is read apart, so it is asked for always. */}
            {seesWork && (
              <div ref={nowRef} className="scroll-mt-14 [&:not(:has(>:not(:empty)))]:hidden">
                {steer.box}
                <TaskNowSection
                  task={task} projectKey={project.key} detail={detail} words={words} latest={latestRun(runs)} runs={runs} pending={pending} reworded={shown?.reworded} newOwner={shown?.newOwner}
                  readOnly={!!rights.whyNotWork} people={runPeople} embed={embed} files={files.working} now={now} change={change}
                  onOpenSession={onOpenSession} onSettled={onSettled} onSeeRun={seeRuns}
                />
              </div>
            )}
            <TaskQuestions taskId={task.id} />
            {planRead.nudge}
            {plan && <Subtasks task={here} read={plan} change={change} mayAdd={rights.known && !rights.whyNotPlan} />}
          </>
        }
        tabs={
          <div ref={tabsRef} className="scroll-mt-14">
            <TaskRecordTabs task={{ ...here, runState: task.runState, assignedAgent: task.assignedAgent }} rights={rights} embed={embed} files={seesWork ? files.working : undefined} seesWork={seesWork} />
          </div>
        }
        details={
          <TaskFactsPanel
            detail={detail} place={place} change={change} rights={rights} seesWork={seesWork} project={project} plan={plan}
            createdBy={shown?.createdBy} onRunAt={actions.openRunAt}
          />
        }
        detailsSummary={taskDetailsSummary(task, place.column?.name ?? null, sprint, now)}
        detailsNote={rights.known && <RoleLine project={project} comments={!rights.whyNotComment} />}
      />
      {actions.dialogs}
      {attention.dialog}
    </>
  )
}

/** Puts the page's actions behind the phone top bar's ⋯ once they are known. */
function PublishPhoneActions({ actions }: { actions: PhoneAction[] }) {
  usePhoneActions(actions)
  return null
}
