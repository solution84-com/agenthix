import { TaskFact, TaskInTool } from '@agenthix/ui/tasks'
import { TaskTitleField } from '../../../components/TaskTextFields'
import type { MilestoneElsewhere } from '../../milestoneElsewhere'
import { dayWords, nothingWords, unseenTasksWords } from '../../roadmapWords'
import { Progress } from '../task/Progress'
import { MilestoneTasks } from './MilestoneTasks'

/**
 * A milestone in a project the person can't see (RD10a): its name, its date, how far it is, the tasks of it they see and how
 * many they can't. Nothing on it can be changed, so there is no ⋯ and no field; a task comes off it on the task's own page.
 */
export function MilestoneElsewherePage({ milestone: m }: { milestone: Extract<MilestoneElsewhere, { opensAs: null }> }) {
  return (
    <TaskInTool
      title={<div className="min-w-0 wrap-anywhere"><TaskTitleField value={m.name} what="name" readOnly onSave={async () => undefined} /></div>}
      description={<p className="text-body text-text-secondary">This milestone is in a project you can't see.</p>}
      now={<>
        <Progress of="task" count={m.total} outOfSight={m.unseen > 0 && <span className="text-small text-text-secondary">{unseenTasksWords(m.unseen)}</span>} />
        <MilestoneTasks tasks={m.tasks} ungroupedTasks={m.ungroupedTasks}>{m.tasks.cards.length + m.tasks.ungrouped.length === 0 && <p className="text-body text-text-muted">{nothingWords(m)}</p>}</MilestoneTasks>
      </>}
      tabs={null}
      detailsSummary={m.released ? 'Released' : dayWords(m.date)}
      details={(
        <section aria-label="When" className="space-y-3">
          <h3 className="text-small font-medium text-text-primary">When</h3>
          <TaskFact label="Date">{dayWords(m.date)}</TaskFact>
          {m.released && <TaskFact label="State">Released</TaskFact>}
        </section>
      )}
    />
  )
}
