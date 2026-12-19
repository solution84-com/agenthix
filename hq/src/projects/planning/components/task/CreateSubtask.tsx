import { useState } from 'react'
import { Button, Modal } from '@agenthix/ui/primitives'
import { NEW_TASK_FORM_ID, type NewTaskFormState } from '../../../newTask/NewTaskForm'
import { NewTaskIn, type MadeTask } from '../../../newTask/NewTaskIn'
import type { NewTaskProject } from '../../../newTask/NewTaskDetails'
import type { NewTaskDefaults } from '../../../newTask/newTaskState'
import { useAskFirst } from '../useAskFirst'
import { takesExisting, type AddTo } from './addTo'

/**
 * New task's own form in a dialog, its parent or its milestone settled where it has one, so the person stays on the page (tasks.md T9). Closed with
 * something written in it, it asks first.
 */
export function CreateSubtask({ to, project, start, onMade, onClose }: {
  /** The task it is made under, or the milestone it is due for. */
  to: AddTo
  /** The project it starts in. */
  project: NewTaskProject
  start: Omit<NewTaskDefaults, 'parent'>
  onMade: (task: MadeTask) => void
  onClose: () => void
}) {
  const [state, setState] = useState<NewTaskFormState>({ busy: false, written: false })
  const { ask, dialog } = useAskFirst()
  const [defaults] = useState<NewTaskDefaults>(() => ({
    ...start,
    ...(to.kind === 'parent' ? { parent: { id: to.task.id, key: to.task.key, title: to.task.title, projectId: to.task.project.id } } : to.kind === 'milestone' ? { milestone: { id: to.milestone.id, name: to.milestone.name, projectId: to.milestone.project.id } } : to.kind === 'operational' ? { operational: true } : {}),
  }))
  const leave = () => {
    if (!state.written) onClose()
    else ask({ title: 'Leave without creating it?', description: 'What you wrote here is lost.', confirmLabel: 'Leave', onConfirm: onClose })
  }
  return (
    <Modal
      open onClose={leave} title={to.kind === 'parent' ? `Create a subtask of ${to.task.key}` : to.kind === 'milestone' ? `Create a task for ${to.milestone.name}` : to.kind === 'operational' ? 'Create an operational task' : `Create ${start.type?.kind === 'INITIATIVE' ? 'an initiative' : 'an epic'}`} maxWidth="max-w-4xl" closeLabel="Close" bounded fullScreenBelow="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={leave}>Cancel</Button>
          <Button type="submit" form={NEW_TASK_FORM_ID} disabled={state.busy || !!state.why} title={state.why}>{state.busy ? 'Creating…' : 'Create'}</Button>
        </div>
      }
    >
      <div className="-m-6"><NewTaskIn project={project} defaults={defaults} settled={takesExisting(to) ? to.kind : undefined} inDialog onMade={onMade} onCreated={onClose} onCancel={leave} onState={setState} /></div>
      {dialog}
    </Modal>
  )
}
