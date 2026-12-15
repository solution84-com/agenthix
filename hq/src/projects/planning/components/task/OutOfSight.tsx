import { useState, type ReactNode } from 'react'
import { getMilestoneOutOfSight, getSubtasksOutOfSight, takeOffMilestone, takeOffSubtask, useAction, useQuery } from 'wasp/client/operations'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { unseenTasksWords } from '../../roadmapWords'
import { outOfSightWords } from '../marks'
import { AddedOutOfSight } from './AddedOutOfSight'

/** "7 in projects you can't see"; pressed, who added them, read only then. */
function OutOfSight({ words, opened }: { words: string; opened: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className={`relative rounded text-left text-small text-text-secondary hover:text-text-primary hover:underline max-sm:after:absolute max-sm:after:-inset-x-2 max-sm:after:-inset-y-3 ${FOCUS_RING}`}
      >
        {words}
      </button>
      {open && opened(() => setOpen(false))}
    </>
  )
}

interface TaskProps { task: { id: string; key: string }; count: number }
/** Of everything beneath a task (tasks.md T6). */
export const SubtasksOutOfSight = (p: TaskProps) => <OutOfSight words={outOfSightWords(p.count)} opened={close => <AddedSubtasks {...p} onClose={close} />} />

function AddedSubtasks({ task, count, onClose }: TaskProps & { onClose: () => void }) {
  const query = useQuery(getSubtasksOutOfSight, { taskId: task.id })
  const takeOff = useAction(takeOffSubtask)
  return <AddedOutOfSight unseen={count} query={query} put={`under ${task.key}`} takeOff={addedBy => takeOff({ taskId: task.id, addedBy })} onClose={onClose} />
}

interface MilestoneProps { milestone: { id: string; name: string }; count: number; released: boolean }
/** "2 tasks you can't see": of everything in a milestone (roadmap.md RD3). */
export const MilestoneOutOfSight = (p: MilestoneProps) => <OutOfSight words={unseenTasksWords(p.count)} opened={close => <AddedToMilestone {...p} onClose={close} />} />

function AddedToMilestone({ milestone: m, count, released, onClose }: MilestoneProps & { onClose: () => void }) {
  const query = useQuery(getMilestoneOutOfSight, { milestoneId: m.id })
  const takeOff = useAction(takeOffMilestone)
  return <AddedOutOfSight unseen={count} query={query} put={`on ${m.name}`} takeOff={addedBy => takeOff({ milestoneId: m.id, addedBy })} readOnly={released} onClose={onClose} />
}
