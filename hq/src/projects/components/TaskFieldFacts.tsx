import { useAction, useQuery, getCustomFields, getTaskFieldValues, setTaskFieldValue } from 'wasp/client/operations'
import { NativeSelect } from '@agenthix/ui/primitives'
import { TaskFact } from '@agenthix/ui/tasks'
import type { CustomFieldView, TaskFieldValue } from '@agenthix/core'
import type { TaskChange } from './TaskFactsPanel'
import { retryUnlessDenied } from '../place/retryUnlessDenied'

/** The project's fields and the task's values in them; no fields, nothing to draw. */
export function useTaskFields(task: { id: string; projectId: string } | null | undefined) {
  const { data: fields } = useQuery(getCustomFields, task ? { projectId: task.projectId } : undefined, { enabled: !!task })
  const { data: values, refetch } = useQuery(getTaskFieldValues, task ? { taskId: task.id } : undefined, { enabled: !!task, retry: retryUnlessDenied })
  return { fields: (fields ?? []) as CustomFieldView[], values: (values ?? []) as TaskFieldValue[], refetch }
}

/**
 * The project's custom fields in a task's Details (spec D4, the task design's key 5): one row per single-select field,
 * "—" for none. A value is a view only: it never touches the task's state. Who may not change them reads each value as
 * text, and a field with none isn't shown (tasks.md T5a).
 */
export function TaskFieldFacts({ task, fields, values, whyNot, change, onChanged }: {
  task: { id: string }
  fields: CustomFieldView[]
  values: TaskFieldValue[]
  /** Why the person may not change the plan, if they may not. */
  whyNot?: string
  change: TaskChange
  onChanged: () => void
}) {
  const set = useAction(setTaskFieldValue)
  return (
    <>
      {fields.map(f => {
        const value = values.find(v => v.fieldId === f.id)?.optionId ?? ''
        if (whyNot) {
          const chosen = f.options.find(o => o.id === value)
          return chosen ? <TaskFact key={f.id} label={f.name}>{chosen.name}</TaskFact> : null
        }
        return (
          <TaskFact key={f.id} label={f.name}>
            <NativeSelect
              size="sm" aria-label={f.name} value={value}
              onChange={e => change(f.name, async () => { await set({ taskId: task.id, fieldId: f.id, optionId: e.target.value || null }); onChanged() })}
            >
              <option value="">—</option>
              {f.options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </NativeSelect>
          </TaskFact>
        )
      })}
    </>
  )
}
