import { useState } from 'react'
import { useAction, useQuery, addSubtasks, findTasks } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button, Modal, SearchField } from '@agenthix/ui/primitives'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../../../shared/failureWords'
import type { FoundTask } from '../../findTasks'
import { TaskWords } from '../pickers/TaskWords'
import { useSettled } from '../pickers/usePicking'

/** Where it would move from, said before it is chosen (tasks.md T10). */
const after = (t: FoundTask) => (t.parent ? `moves here from ${t.parent.key ?? t.parent.name} · ${t.project.name}` : t.project.name)

/**
 * Puts tasks that are there already under this one: found by name or key in any project the person plans in, several at
 * once, all of them or none. Those ticked stay in the list whatever is typed next.
 */
export function AddExisting({ parent, onClose }: { parent: { id: string; key: string }; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const [ticked, setTicked] = useState<FoundTask[]>([])
  const [busy, setBusy] = useState(false)
  const query = useQuery(findTasks, { as: 'subtask', taskId: parent.id, text: useSettled(typed.trim()) }, { keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The tasks' })
  const add = useAction(addSubtasks)
  const attention = useAttention()
  const found = query.data as FoundTask[] | undefined
  const isTicked = (t: FoundTask) => ticked.some(x => x.id === t.id)
  const toggle = (t: FoundTask) => setTicked(isTicked(t) ? ticked.filter(x => x.id !== t.id) : [...ticked, t])
  const shown = found && [...ticked.filter(t => !found.some(f => f.id === t.id)), ...found]

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await add({ taskId: parent.id, subtaskIds: ticked.map(t => t.id) })
      onClose()
    } catch (e) {
      setBusy(false)
      attention.show({ title: 'They weren’t added', text: pressFailureWords(e, 'That did not work.'), retry: () => void save() })
    }
  }
  return (
    <Modal
      open onClose={onClose} title={`Add to ${parent.key}`} maxWidth="max-w-xl" closeLabel="Close" bounded fullScreenBelow="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!ticked.length || busy} title={ticked.length ? undefined : 'Tick a task first'} onClick={() => void save()}>{ticked.length ? `Add ${ticked.length}` : 'Add'}</Button>
        </div>
      }
    >
      <SearchField label="Name or key" value={typed} onChange={setTyped} className="w-full" inputProps={{ autoComplete: 'off' }} />
      <div className="mt-3 h-80 overflow-y-auto max-sm:h-auto">
        {read.failedWithoutData ? read.nudge : !shown ? <p className="py-4 text-small text-text-muted">Loading…</p> : (
          <ul aria-label="Tasks" className="divide-y divide-border-subtle">
            {shown.map(t => (
              <li key={t.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg px-1 py-2 hover:bg-surface-hover">
                  <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={isTicked(t)} onChange={() => toggle(t)} />
                  <TaskWords task={t} after={after(t)} />
                </label>
              </li>
            ))}
            {!shown.length && <li role="status" className="py-4 text-small text-text-muted">{typed ? 'No task matches.' : 'There are no tasks to add.'}</li>}
          </ul>
        )}
      </div>
      {attention.dialog}
    </Modal>
  )
}
