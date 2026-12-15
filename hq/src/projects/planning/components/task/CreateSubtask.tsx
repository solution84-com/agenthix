import { useState } from 'react'
import { Button, Modal } from '@agenthix/ui/primitives'
import { NEW_TASK_FORM_ID, type NewTaskFormState } from '../../../newTask/NewTaskForm'
import { NewTaskIn, type MadeTask } from '../../../newTask/NewTaskIn'
import type { NewTaskProject } from '../../../newTask/NewTaskDetails'
import type { NewTaskDefaults } from '../../../newTask/newTaskState'
import { useAskFirst } from '../useAskFirst'

/** The task a subtask is made under. */
export interface ParentTask { id: string; key: string; title: string; type: { name: string; kind: string } | null; project: NewTaskProject }

/**
 * New task's own form in a dialog, its parent settled, so the person stays on the task (tasks.md T9). Closed with
 * something written in it, it asks first.
 */
export function CreateSubtask({ parent, project, start, onMade, onClose }: {
  parent: ParentTask
  /** The project it starts in. */
  project: NewTaskProject
  start: Omit<NewTaskDefaults, 'parent'>
  onMade: (task: MadeTask) => void
  onClose: () => void
}) {
  const [state, setState] = useState<NewTaskFormState>({ busy: false, written: false })
  const { ask, dialog } = useAskFirst()
  const [defaults] = useState<NewTaskDefaults>(() => ({ ...start, parent: { id: parent.id, key: parent.key, title: parent.title, projectId: parent.project.id } }))
  const leave = () => {
    if (!state.written) onClose()
    else ask({ title: 'Leave without creating it?', description: 'What you wrote here is lost.', confirmLabel: 'Leave', onConfirm: onClose })
  }
  return (
    <Modal
      open onClose={leave} title={`Create a subtask of ${parent.key}`} maxWidth="max-w-4xl" closeLabel="Close" bounded fullScreenBelow="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={leave}>Cancel</Button>
          <Button type="submit" form={NEW_TASK_FORM_ID} disabled={state.busy || !!state.why} title={state.why}>{state.busy ? 'Creating…' : 'Create'}</Button>
        </div>
      }
    >
      <div className="-m-6"><NewTaskIn project={project} defaults={defaults} parentSettled onMade={onMade} onCreated={onClose} onCancel={leave} onState={setState} /></div>
      {dialog}
    </Modal>
  )
}
