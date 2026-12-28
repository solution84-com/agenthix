import { useAction, useQuery, addTasksToSprint, getProjectSprints, removeTasksFromSprint } from 'wasp/client/operations'
import { NativeSelect } from '@agenthix/ui/primitives'
import { TaskFact } from '@agenthix/ui/tasks'
import type { ProjectSprints, SprintSummary } from '../projectSprintView'
import type { TaskChange } from './TaskFactsPanel'

type SprintedTask = { id: string; projectId: string; sprintId?: string | null; planFinish?: string | Date | null; state?: string; type?: { kind: string } | null }

export const FINISHED_SPRINT_KEEPS = 'Its sprint is finished, and keeps its record as it was.'
export const NO_SPRINTS_YET = 'This project has no sprints yet: start them on Sprints.'
export const NOTHING_TO_PLAN_INTO = 'No sprint is in progress or planned: plan the next one on Sprints.'

/** The sprints a task can be planned into: the one in progress and those planned ahead, never a finished one (N7). */
export function sprintChoices(series: ProjectSprints | undefined): SprintSummary[] {
  return series ? [...(series.current ? [series.current] : []), ...series.upcoming] : []
}

function useSprints(projectId: string | undefined) {
  const { data } = useQuery(getProjectSprints, projectId ? { projectId } : undefined, { enabled: !!projectId })
  return data as ProjectSprints | undefined
}

/** Why the task's sprint cannot be changed here, if it cannot; null when it can. */
export function sprintFixedWhy(task: SprintedTask, series: ProjectSprints | undefined, whyNot?: string): string | null {
  if (whyNot) return whyNot
  if (task.sprintId && series?.past.some(s => s.id === task.sprintId)) return FINISHED_SPRINT_KEEPS
  if (series && sprintChoices(series).length === 0) return series.past.length === 0 ? NO_SPRINTS_YET : NOTHING_TO_PLAN_INTO
  return null
}

/**
 * A task's sprint in Details (D8, D13): one of the project's sprints or none, by name; its dates show only on
 * Sprints. Choosing one plans the task into it (a Backlog task moves to To do, N1); None takes it out, its state as
 * it is. A finished sprint keeps its record, so a task in one stays.
 */
export function TaskSprintFact({ task, whyNot, change, onChanged }: {
  task: SprintedTask
  /** Why the person may not change the plan, if they may not. */
  whyNot?: string
  change: TaskChange
  onChanged: () => void
}) {
  const series = useSprints(task.projectId)
  const plan = useAction(addTasksToSprint)
  const takeOut = useAction(removeTasksFromSprint)
  const choices = sprintChoices(series)
  const current = task.sprintId ? [series?.current, ...(series?.upcoming ?? []), ...(series?.past ?? [])].find(s => s?.id === task.sprintId) : null
  const why = sprintFixedWhy(task, series, whyNot)
  // One with a date is among what is next even so, and says it is outside the sprint, as the Overview does (Home and Questions spec, H15).
  const outside = !!series?.current && task.sprintId !== series.current.id && !!task.planFinish && task.state !== 'DONE'
  // Who may not plan reads its sprint by name, and nothing where it is in none (tasks.md T5a).
  if (whyNot) return current || outside ? <TaskFact label="Sprint">{current?.title}{outside && <NotInThisSprint />}</TaskFact> : null
  const choose = (sprintId: string) => change('The sprint', async () => {
    if (sprintId) await plan({ sprintId, taskIds: [task.id] })
    else await takeOut({ projectId: task.projectId, taskIds: [task.id] })
    onChanged()
  })
  return (
    <TaskFact label="Sprint">
      <span title={why ?? undefined} className="block">
        <NativeSelect size="sm" aria-label="Sprint" value={task.sprintId ?? ''} disabled={!series || !!why} onChange={e => choose(e.target.value)}>
          <option value="">None</option>
          {current && !choices.includes(current) && <option value={current.id}>{current.title}</option>}
          {choices.map(s => <option key={s.id} value={s.id}>{s.title}{s.status === 'current' ? ' (current)' : ''}</option>)}
        </NativeSelect>
      </span>
      {outside && <NotInThisSprint />}
    </TaskFact>
  )
}

const NotInThisSprint = () => <span className="mt-1 block text-small text-text-muted">Not in this sprint</span>

/** The task's sprint by name; null when it is in none, or while it is read. */
export function useTaskSprintName(task: SprintedTask | null | undefined): string | null {
  const series = useSprints(task?.sprintId ? task.projectId : undefined)
  if (!task?.sprintId || !series) return null
  return [series.current, ...series.upcoming, ...series.past].find(s => s?.id === task.sprintId)?.title ?? null
}
