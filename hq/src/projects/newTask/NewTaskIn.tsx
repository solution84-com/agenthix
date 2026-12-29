import { useMemo, useRef, useState } from 'react'
import type { CustomFieldView, TaskTypeView } from '@agenthix/core'
import { useAuth } from 'wasp/client/auth'
import { roleWorks } from '@agenthix/core'
import { useQuery, getProjectMembers, getTaskTypes, getProjectSprints, getCustomFields } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { TaskModelField } from '../../models-settings/components/TaskModelField'
import { useProjectAgents } from '../hooks/useProjectAgents'
import { TaskWorkspaceField } from '../components/TaskWorkspaceField'
import { usePlacesFor, useNewTaskPlaces } from '../pages/NewTaskInMenu'
import { sprintPickChoices } from '../pages/taskSelectionWords'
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
export function NewTaskIn({ project: first, defaults, settled, onMade, onCreated, onCancel, topBarOnPhone, inDialog, onState }: {
  /** The project it starts in. */
  project: NewTaskProject
  defaults: NewTaskDefaults
  /** Each one made, those of Create more too. */
  onMade?: (task: MadeTask) => void
  /** Made, with Create more off. */
  onCreated: (task: MadeTask) => void
} & Pick<NewTaskFormProps, 'settled' | 'onCancel' | 'topBarOnPhone' | 'inDialog' | 'onState'>) {
  const anywhere = useNewTaskPlaces(), forThat = usePlacesFor(settled === 'parent' ? defaults.parent?.projectId : defaults.milestone?.projectId)
  const projects = settled ? forThat : anywhere
  // Kept whole: one the person may no longer plan in is still the one this form is for.
  const [project, setProject] = useState(first)
  const projectId = project.id
  const rights = useTaskRights(projectId)
  const seesWork = !rights.whyNotWork
  const typesQuery = useQuery(getTaskTypes, { projectId, offered: true })
  const typesRead = useBackgroundRead(typesQuery, { what: 'The project’s types' })
  const sprintsQuery = useQuery(getProjectSprints, { projectId })
  const sprintsRead = useBackgroundRead(sprintsQuery, { what: 'The project’s sprints' })
  const fieldsQuery = useQuery(getCustomFields, { projectId })
  const fieldsRead = useBackgroundRead(fieldsQuery, { what: 'The project’s fields' })
  const series = sprintsQuery.data, fieldRows = fieldsQuery.data
  const agents = useProjectAgents(projectId)
  const { data: me } = useAuth()
  const membersQuery = useQuery(getProjectMembers, { projectId })
  const membersRead = useBackgroundRead(membersQuery, { what: 'The project’s people' })
  const members = membersQuery.data
  const owners = useMemo(() => {
    const own = members?.find(m => m.userId === me?.id)
    const others = (members ?? []).filter(m => m.userId !== me?.id && roleWorks(m.role) && m.person.state === 'active')
    // Whoever makes it owns it, whether the others can be read or not.
    if (!own) return me ? [{ userId: me.id, name: 'You' }] : []
    return [own, ...others].map(m => ({ userId: m.userId, name: m.person.name }))
  }, [members, me])
  const actions = useNewTaskActions()
  // A try that failed after the task was made carries on from there; a success starts a new one.
  const progress = useRef(freshProgress())
  const made = useRef<MadeTask | null>(null)
  const types = useMemo(() => (typesQuery.data ?? []) as TaskTypeView[], [typesQuery.data])
  const sprints = useMemo(() => sprintPickChoices(series as ProjectSprints | undefined), [series])

  return (
    <>
      {[typesRead.nudge, sprintsRead.nudge, fieldsRead.nudge].map((nudge, i) => nudge && <div key={i} className="px-6 pt-4 max-sm:px-3">{nudge}</div>)}
      <NewTaskForm
        defaults={defaults} types={types} agents={agents} project={project} projects={projects} settled={settled} seesWork={seesWork}
        sprints={sprints} fields={(fieldRows ?? []) as CustomFieldView[]} owners={owners} onOwnersAgain={membersRead.failedWithoutData ? membersRead.retry : undefined} blockedReason={rights.whyNotPlan} topBarOnPhone={topBarOnPhone} inDialog={inDialog} onState={onState}
        // A task made in the project before, with a step after it that failed, stays there: the next try makes one here.
        onProject={(id) => { progress.current = freshProgress(); setProject(projects.find(p => p.id === id) ?? first) }}
        renderModel={({ agentId, value, onChange }) => <TaskModelField projectId={projectId} agentId={agentId} value={value} onChange={onChange} />}
        renderWorkspace={({ value, onChange }) => <TaskWorkspaceField projectId={projectId} value={value ?? ''} onChange={id => onChange(id ?? null)} />}
        onCreate={async (values) => {
          const workspaceId = !seesWork ? null : values.workspaceId ?? null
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
