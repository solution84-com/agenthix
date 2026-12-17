import { PinButton } from '../../pins/components/PinButton'
import { useRecordOpen } from '../../navigation/useRecordOpen'
import { TaskTitleField, TITLE_ACTION } from './TaskTextFields'

/**
 * A task's title, edited in place, with its pin to the right (navigation, places.md L12): the same in the Tasks tool,
 * on a board and on the task's own page, phone included. Drawn once the task is read, so it also records the open (L13).
 */
export function TaskTitleRow({ taskId, title, readOnly, onSave }: {
  taskId: string
  title: string
  readOnly?: boolean
  onSave: (title: string) => Promise<void>
}) {
  useRecordOpen('TASK', taskId)
  return (
    <div className="flex min-w-0 items-start gap-1">
      <div className="min-w-0 flex-1"><TaskTitleField value={title} readOnly={readOnly} onSave={onSave} /></div>
      <PinButton kind="TASK" itemId={taskId} className={`shrink-0 ${TITLE_ACTION} max-sm:w-11 max-sm:p-3.5`} says={{ pin: `Pin ${title}`, unpin: `Unpin ${title}` }} />
    </div>
  )
}
