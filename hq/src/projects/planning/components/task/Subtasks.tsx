import { useState } from 'react'
import { useAction, takeOffSubtask } from 'wasp/client/operations'
import type { TaskChange } from '../../../components/TaskFactsPanel'
import type { PlanCard } from '../../planCards'
import type { TaskSubtasks } from '../../subtasks'
import { useAskFirst } from '../useAskFirst'
import type { ParentTask } from './addTo'
import { SubtasksOutOfSight } from './OutOfSight'
import { Progress } from './Progress'
import { QuickAdd } from './QuickAdd'
import { TaskRows } from './TaskRows'

/**
 * A task's Progress and its subtasks (tasks.md T6, T7), of any type and from any project. Taking one off leaves it as it
 * is in its project, under nothing.
 */
export function Subtasks({ task, read, change, mayAdd }: {
  task: ParentTask
  read: TaskSubtasks
  change: TaskChange
  /** Whether the person plans here: the card's last row then adds one. */
  mayAdd: boolean
}) {
  const takeOff = useAction(takeOffSubtask)
  const { ask, dialog } = useAskFirst()
  const [fresh, setFresh] = useState<string>()
  // What someone is adding stays though they may no longer add: hq says why when they press, and the name is theirs.
  const [holding, setHolding] = useState(false)
  const adds = mayAdd || holding
  const may = new Set(read.subtasks.filter(t => t.mayTakeOff).map(t => t.id))
  const remove = (t: PlanCard) => change(`${t.key}’s parent`, () => takeOff({ taskId: task.id, subtaskId: t.id }))
  const actionOf = (t: PlanCard) => (may.has(t.id) ? {
    label: `Remove from ${task.key}`,
    onSelect: () => (t.mayPlan ? remove(t) : ask({
      title: `Remove ${t.key} from ${task.key}?`, confirmLabel: 'Remove', onConfirm: () => remove(t),
      description: `It stays as it is in ${t.project.name}. Only someone who plans there can put it back.`,
    })),
  } : undefined)
  return (
    <>
      <Progress of="subtask" count={read.progress} outOfSight={read.unseen > 0 && <SubtasksOutOfSight task={task} count={read.unseen} />} />
      {(read.subtasks.length > 0 || adds) && (
        <TaskRows title="Subtasks" tasks={read.subtasks} actionOf={actionOf} marked={fresh}>
          {adds && <QuickAdd key={task.id} to={{ kind: 'parent', task }} onHolds={setHolding} onMade={setFresh} />}
        </TaskRows>
      )}
      {dialog}
    </>
  )
}
