import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAction, useQuery, moveTask, updateTask, updateTaskPlan, archiveTask, addTasksToSprint, getProjectSprints } from 'wasp/client/operations'
import { TasksPickDialog, type TaskListRowData } from '@agenthix/ui/tasks'
import { useProjectAgents } from '../hooks/useProjectAgents'
import { bulkOutcome, NO_SPRINT_YET, sprintPickChoices } from './taskSelectionWords'
import type { ProjectSprints } from '../projectSprintView'
import { pressFailureWords } from '../../shared/failureWords'
import type { ParentChoice } from '../planning/components/pickers/ParentSearch'
import { SetParentDialog } from './SetParentDialog'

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
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [picking, setPicking] = useState<Picking>(null)
  const agents = useProjectAgents(projectId)
  const move = useAction(moveTask)
  const update = useAction(updateTask)
  const plan = useAction(updateTaskPlan)
  const archive = useAction(archiveTask)
  const addToSprint = useAction(addTasksToSprint)
  const { data: series } = useQuery(getProjectSprints, { projectId })
  const sprints = sprintPickChoices(series as ProjectSprints | undefined)

  // A line that leaves the list (another card, a filter, archived) leaves the selection too.
  const shown = useMemo(() => new Set(rows.map(r => r.id)), [rows])
  useEffect(() => {
    setSelected(prev => {
      const kept = [...prev].filter(id => shown.has(id))
      return kept.length === prev.size ? prev : new Set(kept)
    })
  }, [shown])

  const toggle = (row: TaskListRowData) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(row.id)) next.delete(row.id)
    else next.add(row.id)
    return next
  })
  const clear = () => setSelected(new Set())

  async function each(what: string, run: (id: string) => Promise<unknown>) {
    const ids = [...selected]
    const results = await Promise.allSettled(ids.map(run))
    const failed = ids.filter((_, i) => results[i].status === 'rejected')
    const firstReason = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason
    setSelected(new Set(failed))
    const keys = failed.map(id => rows.find(r => r.id === id)?.key ?? 'a task')
    const text = bulkOutcome(what, keys, ids.length, firstReason === undefined ? null : pressFailureWords(firstReason))
    if (text) onFailure(text)
  }

  const count = selected.size
  const actions: SelectionAction[] = [
    { label: 'Move to To do', onSelect: () => void each('moved to To do', id => move({ taskId: id, state: 'TODO' })) },
    { label: 'Add to sprint…', onSelect: () => setPicking('sprint'), disabledWhy: series && sprints.length === 0 ? NO_SPRINT_YET : undefined },
    { label: 'Set parent…', onSelect: () => setPicking('parent') },
    { label: 'Assign agent…', onSelect: () => setPicking('agent'), disabledWhy: whyNotAgent },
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
      tasks={rows.filter(r => selected.has(r.id))} near={parents} project={project} onClose={() => setPicking(null)}
      onPick={parentId => { setPicking(null); void each(parentId ? 'put under the parent' : 'taken off their parent', id => plan({ taskId: id, parentId })) }}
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
