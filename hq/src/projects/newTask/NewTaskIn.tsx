import { useMemo, useRef, useState } from 'react'
import type { CustomFieldView, TaskTypeView } from '@agenthix/core'
import { useQuery, getTaskTypes, getTaskWorkspaces, getProjectSprints, getCustomFields } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useUsername } from '../../shared/useUsername'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { TaskModelField } from '../../models-settings/components/TaskModelField'
import { useProjectAgents } from '../hooks/useProjectAgents'
import { TaskWorkspaceField, defaultTaskWorkspace } from '../components/TaskWorkspaceField'
import { useNewTaskPlaces } from '../pages/NewTaskInMenu'
import { sprintPickChoices } from '../pages/taskSelectionWords'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import type { ProjectSprints } from '../projectSprintView'
import { NewTaskForm, type NewTaskFormProps } from './NewTaskForm'
import type { NewTaskProject } from './NewTaskDetails'
import type { NewTaskDefaults } from './newTaskState'
import { useNewTaskActions } from './useNewTaskActions'
import { createNewTask, freshProgress } from './createNewTask'

/** The task just made: its id, and the key it is opened by. */
export interface MadeTask { id: string; key: string }

/**
 * New task's form over what hq has (tasks.md T11): the types, sprints, fields and agents of the project chosen, read
 * again when another is, and of the projects the person plans in. `NewTaskPage` and a subtask's dialog both draw this one.
 */
export function NewTaskIn({ project: first, defaults, parentSettled, onMade, onCreated, onCancel, topBarOnPhone, onState }: {
  /** The project it starts in. */
  project: NewTaskProject
  defaults: NewTaskDefaults
  /** Each one made, those of Create more too. */
  onMade?: (task: MadeTask) => void
  /** Made, with Create more off. */
  onCreated: (task: MadeTask) => void
} & Pick<NewTaskFormProps, 'parentSettled' | 'onCancel' | 'topBarOnPhone' | 'onState'>) {
  const projects = useNewTaskPlaces()
  const [projectId, setProjectId] = useState(first.id)
  const project = projects.find(p => p.id === projectId) ?? first
  const rights = useTaskRights(projectId)
  const seesWork = !rights.whyNotWork
  const typesQuery = useQuery(getTaskTypes, { projectId })
  const typesRead = useBackgroundRead(typesQuery, { what: 'The project’s types' })
  const { data: workspaces } = useQuery(getTaskWorkspaces, { projectId, taskId: null }, { enabled: rights.known && seesWork, retry: retryUnlessDenied })
  const { data: series } = useQuery(getProjectSprints, { projectId })
  const { data: fieldRows } = useQuery(getCustomFields, { projectId })
  const agents = useProjectAgents(projectId)
  const personName = useUsername()
  const actions = useNewTaskActions()
  // A try that failed after the task was made carries on from there; a success starts a new one.
  const progress = useRef(freshProgress())
  const made = useRef<MadeTask | null>(null)
  const types = useMemo(() => (typesQuery.data ?? []) as TaskTypeView[], [typesQuery.data])
  const sprints = useMemo(() => sprintPickChoices(series as ProjectSprints | undefined), [series])

  return (
    <>
      {typesRead.nudge && <div className="px-6 pt-4 max-sm:px-3">{typesRead.nudge}</div>}
      <NewTaskForm
        defaults={defaults} types={types} agents={agents} project={project} projects={projects} parentSettled={parentSettled} seesWork={seesWork}
        sprints={sprints} fields={(fieldRows ?? []) as CustomFieldView[]} personName={personName} blockedReason={rights.whyNotPlan} topBarOnPhone={topBarOnPhone} onState={onState}
        // A task made in the project before, with a step after it that failed, stays there: the next try makes one here.
        onProject={(id) => { progress.current = freshProgress(); setProjectId(id) }}
        renderModel={({ agentId, value, onChange }) => <TaskModelField projectId={projectId} agentId={agentId} value={value} onChange={onChange} />}
        renderWorkspace={({ value, onChange }) => <TaskWorkspaceField projectId={projectId} value={value === null ? '' : value} onChange={id => onChange(id ?? null)} />}
        onCreate={async (values) => {
          const workspaceId = !seesWork ? null : values.workspaceId !== undefined ? values.workspaceId : defaultTaskWorkspace(workspaces) || null
          const { id, number } = await createNewTask(projectId, values, workspaceId, actions, progress.current, seesWork)
          progress.current = freshProgress()
          made.current = { id, key: `${project.key}-${number}` }
          onMade?.(made.current)
          return { number }
        }}
        onCreated={() => onCreated(made.current!)} onCancel={onCancel}
      />
    </>
  )
}
