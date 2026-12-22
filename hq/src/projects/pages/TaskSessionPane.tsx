import { useSearchParams } from 'react-router'
import { useQuery, getTaskByKey } from 'wasp/client/operations'
import { TaskSessionView } from '@agenthix/ui/tasks'
import { MarkdownMessage } from '../../shared/components/MarkdownMessage'
import { useWhyNotWork } from '../../shared/hooks/useMayWork'
import { useTaskRuns, type TaskRunsTask } from './useTaskRuns'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { NotFound } from '../../notFound/NotFound'
import { noRecord, saysNotFound } from '../../notFound/notFoundWords'

export const renderMarkdown = (p: { content: string; className?: string }) => <MarkdownMessage content={p.content} className={p.className} />

/**
 * A task's runs inside the tools panel and on `/tasks/WEB-27/session`: the same timeline as the task page's Runs tab
 * (T0), under a header. Nothing is typed into a run here; the task's conversation steers the work.
 */
export function TaskSessionPane({ taskKey, onBack }: { taskKey: string; onBack?: () => void }) {
  const query = useQuery(getTaskByKey, { taskKey })
  const { data: task } = query
  const read = useBackgroundRead(query, { what: taskKey })
  const whyNotWork = useWhyNotWork(task?.projectId)
  const [params] = useSearchParams()
  const { timeline, runCount, dialog } = useTaskRuns(task as TaskRunsTask | null | undefined, whyNotWork)
  if (!task && saysNotFound(query.error)) return <NotFound words={noRecord('task', taskKey)} />
  if (read.failedWithoutData) return <div className="px-4 py-4">{read.nudge}</div>
  const agentName = timeline.agentName
  return (
    <>
      <TaskSessionView
        {...timeline}
        backLabel={onBack ? taskKey : undefined}
        onBack={onBack}
        summary={`${taskKey} · ${agentName} · ${runCount} run${runCount === 1 ? '' : 's'}`}
        openRunId={params.get('run')}
        renderMarkdown={renderMarkdown}
      />
      {dialog}
    </>
  )
}

