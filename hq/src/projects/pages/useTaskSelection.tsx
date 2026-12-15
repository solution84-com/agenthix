import { useState, type ReactNode } from 'react'
import { useAction, useQuery, moveTask, updateTask, updateTaskPlan, archiveTask, addTasksToSprint, getProjectSprints } from 'wasp/client/operations'
import { TasksPickDialog, type TaskListRowData } from '@agenthix/ui/tasks'
import { useProjectAgents } from '../hooks/useProjectAgents'
import { NO_SPRINT_YET, sprintPickChoices } from './taskSelectionWords'
import type { ProjectSprints } from '../projectSprintView'
import type { ParentChoice } from '../planning/components/pickers/ParentSearch'
import { SetParentDialog } from './SetParentDialog'
import { placedWords, useTicked } from './useTicked'

export type SelectionAction = { label: string; onSelect: () => void; danger?: boolean; disabledWhy?: string }

type Picking = 'sprint' | 'parent' | 'agent' | null

/**
 * The lines ticked on a project's Tasks (T4), and what can be done with them: Move to To do (each on its type's
 * default To do column), Add to sprint… (the current or an upcoming sprint; a Backlog task moves to To do, N1), Set parent…, Assign agent…, Select all and Archive. Each is the one-task
 * action, once per task; nothing starts work (D6). A failure on some tasks is said in the attention dialog, naming
 * them; the ticks stay on what did not change.
 */
export function useTaskSelection({ project, rows, parents, enabled, whyNotAgent, onFailure }: {
  project: { id: string; key: string; name: string }
  /** The lines shown, for Select all and for naming a failure. */
  rows: TaskListRowData[]
  /** The parents the list has, offered before one is searched for. */
  parents: readonly ParentChoice[]
  /** False for someone who may not change tasks here: nothing can be ticked. */
  enabled: boolean
  /** Why they may not choose an agent: someone who only plans. */
  whyNotAgent?: string
  onFailure: (text: string) => void
}) {
  const projectId = project.id
  const { selected, setSelected, toggle, clear, each } = useTicked(rows, onFailure)
  const [picking, setPicking] = useState<Picking>(null)
  const agents = useProjectAgents(projectId)
  const move = useAction(moveTask)
  const update = useAction(updateTask)
  const plan = useAction(updateTaskPlan)
  const archive = useAction(archiveTask)
  const addToSprint = useAction(addTasksToSprint)
  const { data: series } = useQuery(getProjectSprints, { projectId })
  const sprints = sprintPickChoices(series as ProjectSprints | undefined)

  const count = selected.size
  const actions: SelectionAction[] = [
    { label: 'Move to To do', onSelect: () => void each('moved to To do', id => move({ taskId: id, state: 'TODO' })) },
    { label: 'Add to sprint…', onSelect: () => setPicking('sprint'), disabledWhy: series && sprints.length === 0 ? NO_SPRINT_YET : undefined },
    { label: 'Set parent…', onSelect: () => setPicking('parent') },
    // Not for who may not choose one: the page says why once (tasks.md T5b).
    ...(whyNotAgent ? [] : [{ label: 'Assign agent…', onSelect: () => setPicking('agent') }]),
    { label: `Select all ${rows.length}`, onSelect: () => setSelected(new Set(rows.map(r => r.id))) },
    { label: `Archive ${count} task${count === 1 ? '' : 's'}`, danger: true, onSelect: () => void each('archived', id => archive({ taskId: id })) },
  ]

  const dialog: ReactNode = picking === 'sprint' ? (
    <TasksPickDialog
      title={`Add ${count} task${count === 1 ? '' : 's'} to a sprint`} label="Sprint" submit="Add to sprint"
      choices={sprints} onClose={() => setPicking(null)}
      onPick={sprintId => { setPicking(null); if (sprintId) void each('added to the sprint', id => addToSprint({ sprintId, taskIds: [id] })) }}
    />
  ) : picking === 'parent' ? (
    <SetParentDialog
      tasks={rows.filter(r => selected.has(r.id))} near={parents} onClose={() => setPicking(null)}
      onPick={parentId => { setPicking(null); void each(placedWords(parentId), id => plan({ taskId: id, parentId })) }}
    />
  ) : picking === 'agent' ? (
    <TasksPickDialog
      title={`Assign an agent to ${count} task${count === 1 ? '' : 's'}`} label="Agent" none="No agent" submit="Assign"
      choices={agents.map(a => ({ id: a.id, name: a.name }))} onClose={() => setPicking(null)}
      onPick={agentId => { setPicking(null); void each(agentId ? 'assigned' : 'unassigned', id => update({ taskId: id, assignedAgentId: agentId })) }}
    />
  ) : null

  return {
    selected: enabled ? selected : new Set<string>(),
    toggle,
    /** A touch held on a line: selection starts with it ticked. */
    longPress: (row: TaskListRowData) => setSelected(prev => (prev.has(row.id) ? prev : new Set([...prev, row.id]))),
    clear,
    count: enabled ? count : 0,
    actions,
    dialog,
  }
}
