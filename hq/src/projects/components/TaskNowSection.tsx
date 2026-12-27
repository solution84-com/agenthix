import { connectedAgentName, runWaitText } from '@agenthix/ui/tasks'
import type { PendingManifestData } from '@agenthix/ui/sessions'
import type { MarkdownEmbedContext } from '../../shared/components/MarkdownMessage'
import type { TaskReworded as Reworded } from '../taskWords'
import type { NewOwner } from '../queries'
import type { useTaskDetail } from '../hooks/useTaskDetail'
import { heldTaskNotice, lostAccessRunNotice } from '../pages/taskHeldNotice'
import { ConnectedAgentNow } from '../holder/components/ConnectedAgentNow'
import { NowOrAsks } from './agentAsks/NowOrAsks'
import { TaskAgentAsks } from './agentAsks/TaskAgentAsks'
import { waitsForAnswer } from './agentAsks/agentAskWords'
import type { TaskChange } from './TaskFactsPanel'
import { TaskLostAccess } from './TaskLostAccess'
import { TaskNow } from './TaskNow'
import { TaskResultMarkdown } from './TaskResultMarkdown'
import { TaskNewOwner } from './TaskNewOwner'
import { TaskReworded } from './TaskReworded'
import { TaskWaiting } from './TaskWaiting'
import type { TaskView } from './taskView'
import { nowKind, runCountOf, type PageRun, type taskPageWords } from './taskPageState'
import type { TaskFilesFacts } from './TaskWorkingFiles'
import type { RunPeople } from './useRunPeople'

/**
 * A task's Now (tasks.md T2), for who sees its work: whose change of its words waits to be read, the run that is going,
 * what waits for a person, what its run asked other agents, what came of it or why it failed.
 */
export function TaskNowSection({ task, projectKey, detail, words, latest, runs, pending, reworded, newOwner, readOnly, people, embed, files, now, change, onOpenSession, onSettled, onSeeRun }: {
  task: TaskView
  projectKey: string
  detail: ReturnType<typeof useTaskDetail>
  words: ReturnType<typeof taskPageWords>
  latest: PageRun | null
  runs: PageRun[] | null
  pending: PendingManifestData | null
  reworded?: Reworded | null
  newOwner?: NewOwner | null
  readOnly: boolean
  people: RunPeople
  embed?: MarkdownEmbedContext
  files: TaskFilesFacts
  now: Date
  change: TaskChange
  onOpenSession: () => void
  onSettled: () => void
  onSeeRun: () => void
}) {
  const session = detail.taskSession as { id: string } | null | undefined
  const agentName = task.assignedAgent?.name
  const held = words.kind === 'unread'
  return (
    <div className="space-y-3">
      {reworded && <TaskReworded taskId={task.id} reworded={reworded} held={held} readOnly={readOnly} change={change} />}
      {newOwner && (newOwner.you || held) && <TaskNewOwner taskId={task.id} owner={newOwner} held={held} readOnly={readOnly} change={change} />}
      {task.connectedAgent && <ConnectedAgentNow agent={task.connectedAgent} />}
      <NowOrAsks
        task={task}
        now={held ? null : lostAccessRunNotice(task) ? <TaskLostAccess taskId={task.id} onChanged={onSettled} /> : (
          <TaskNow
            kind={nowKind(words, task, latest)} words={words} latest={latest} result={task.result}
            agentName={agentName ?? null} connectedName={task.connectedAgent ? connectedAgentName(task.connectedAgent) : null} scheduledAt={task.scheduleAt} now={now} readOnly={readOnly} busy={detail.actionBusy} startedBy={people.startedBy}
            waitText={heldTaskNotice(task) ?? runWaitText(task.runWait)}
            approval={
              <TaskWaiting
                session={session ? { id: session.id, agentName: agentName ?? 'Agent', runCount: runCountOf(runs) } : null}
                pending={pending} onOpenSession={onOpenSession} onSettled={onSettled} readOnly={readOnly} runPerson={people.notified}
              />
            }
            onDismiss={() => change('The run', () => detail.handleDismissRun())}
            onSeeRun={onSeeRun}
            renderMarkdown={text => <TaskResultMarkdown content={text} className="text-reading" embed={embed} loc={files.loc} />}
          />
        )}
        asks={
          <TaskAgentAsks
            taskId={task.id} projectKey={projectKey} version={`${task.runState}|${task.runStateReason ?? ''}`} waiting={waitsForAnswer(task)} onChanged={onSettled}
            agentName={agentName ?? 'The agent'} onStopWaiting={readOnly ? undefined : () => detail.handleDismissRun()}
          />
        }
      />
    </div>
  )
}
