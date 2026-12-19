import { useAttention } from '../../../../shared/components/AttentionDialog'
import { Button } from '@agenthix/ui/primitives'
import type { NoMilestoneTasks } from '../../noMilestoneRead'
import { UNGROUPED, ungroupedWords } from '../../roadmapWords'
import { TaskLines, TASKS_CARD, TasksFoot } from '../task/TaskRows'
import { useGrouping } from './useGrouping'

/**
 * The ungrouped tasks with no milestone (roadmap.md RD4a), as a milestone's page lists its own: ticked, they are given a parent.
 * `onMore`: asks for more of a long list.
 */
export function NoMilestoneList({ tasks: { ungrouped, ungroupedTasks, cards, left }, onMore }: { tasks: NoMilestoneTasks; onMore: () => void }) {
  const attention = useAttention()
  const grouping = useGrouping({ ungrouped, cards, onFailure: text => attention.show({ text }) })
  return (
    <div className="space-y-4 px-6 pt-6 max-lg:px-3">
      <div>
        <h1 className="text-h2 font-medium text-text-primary">{UNGROUPED}</h1>
        {ungroupedTasks.total > 0 && <p className="mt-1 text-small tabular-nums text-text-secondary">{ungroupedWords(ungroupedTasks.total)}, with no milestone · {ungroupedTasks.done} done</p>}
      </div>
      {ungrouped.length === 0 ? <p className="text-body text-text-muted">Every task here has a milestone, or is in an epic or initiative.</p> : (
        <section aria-label={UNGROUPED} className={`${TASKS_CARD} [&>ul:first-child]:border-t-0`}>
          {/* A long list: what is done with the ticked ones stays in reach. */}
          {grouping.bar && <div className="sticky top-0 z-10 overflow-hidden rounded-t-xl bg-card">{grouping.bar}</div>}
          <TaskLines title={UNGROUPED} tasks={ungrouped} ticks={grouping.ticks} whole />
          {left > 0 && <TasksFoot><Button variant="secondary" size="sm" onClick={onMore}>Show more, {left} left</Button></TasksFoot>}
        </section>
      )}
      {grouping.dialog}
      {attention.dialog}
    </div>
  )
}
