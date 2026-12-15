import { useState } from 'react'
import { useQuery, findTasks } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { FindAs, FoundTask } from '../../findTasks'
import { PickerField } from './PickerField'
import { TaskWords } from './TaskWords'
import { useSettled, willSee } from './usePicking'

export interface TaskPickerProps {
  label: string
  /** What is chosen, in words; null for nothing. */
  value: string | null
  none: string
  why?: string
  /** What it is chosen as: `parent` for a task still being made needs no `taskId`. */
  as: Extract<FindAs, 'parent' | 'blocker'>
  taskId?: string
  /** The project of the task it is for: choosing from another one says what that tells its people. */
  project?: { id: string; name: string }
  /** Ids not offered, such as those chosen already. */
  without?: readonly string[]
  onPick: (task: FoundTask) => void
  clear?: { words: string; onClear: () => void }
  /** Told as its search opens and closes. */
  onOpen?: (open: boolean) => void
}

/** Choosing one task by its name or key, from any project whose tasks the person sees (tasks.md T4). */
export function TaskPicker({ label, value, none, why, as, taskId, project, without = [], onPick, clear, onOpen }: TaskPickerProps) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const text = useSettled(typed.trim())
  // What was found before stays until the next answer, so the list doesn't blink as they type.
  const query = useQuery(findTasks, { as, taskId, ...(taskId ? {} : { projectId: project?.id }), text }, { enabled: open, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The tasks' })
  const found: FoundTask[] | undefined = query.data?.filter(t => !without.includes(t.id))
  const elsewhere = !!project && as === 'parent' && !!found?.some(t => t.project.id !== project.id)
  return (
    <PickerField
      label={label} value={value} none={none} why={why} searchLabel="Name or key" typed={typed} onTyped={setTyped} onOpen={(next) => { setOpen(next); onOpen?.(next) }}
      choices={found?.map(t => ({ id: t.id, words: <TaskWords task={t} /> }))} onPick={id => onPick(found!.find(t => t.id === id)!)} clear={clear}
      failed={read.failedWithoutData ? read.nudge : undefined} empty="No task matches." note={elsewhere ? willSee(project.name) : undefined}
    />
  )
}
