import { useState } from 'react'
import { Button, Modal, SearchField } from '@agenthix/ui/primitives'
import type { TaskListRowData } from '@agenthix/ui/tasks'
import { ParentWords, useParentChoices, type ParentChoice } from '../planning/components/pickers/ParentSearch'
import { willSee } from '../planning/components/pickers/usePicking'

/** Ticked tasks whose parent the person can't open, so couldn't choose again once it is changed. */
export function outOfReachWords(tasks: readonly Pick<TaskListRowData, 'parent'>[]): string | null {
  const n = tasks.filter(t => t.parent && !t.parent.id).length
  if (n === 0) return null
  return tasks.length === 1 ? 'Its parent is in a project you can’t see: you couldn’t put it back.'
    : n === 1 ? '1 of them has a parent in projects you can’t see: you couldn’t put it back.'
      : `${n} of them have parents in projects you can’t see: you couldn’t put them back.`
}

/**
 * One parent for every ticked task, or none: a search over the tasks of any project the person sees (tasks.md T4). They may
 * be of several projects, but all private or all shared, since the two go under none of each other's (access.md A15).
 */
export function SetParentDialog({ tasks, near, onPick, onClose }: {
  tasks: readonly Pick<TaskListRowData, 'id' | 'parent' | 'project'>[]
  /** The parents the list has, shown before anything is typed. */
  near: readonly ParentChoice[]
  onPick: (parentId: string | null) => void
  onClose: () => void
}) {
  const what = tasks.length === 1 ? { taskId: tasks[0]!.id } : { projectId: tasks[0]?.project.id }
  const ids = new Set(tasks.map(t => t.id))
  const { typed, setTyped, choices, failed } = useParentChoices(near.filter(n => !ids.has(n.id)), what)
  const [chosen, setChosen] = useState<ParentChoice | 'none' | null>(null)
  const shown = choices?.filter(t => !ids.has(t.id))
  // What is chosen stays in the list whatever is typed next.
  const rows = shown && chosen && chosen !== 'none' && !shown.some(t => t.id === chosen.id) ? [chosen, ...shown] : shown
  // Whose people will see the parent named: those of each task's project but the parent's own.
  const told = chosen && chosen !== 'none' ? [...new Set(tasks.filter(t => !chosen.key.startsWith(`${t.project.key}-`)).map(t => t.project.name))] : []
  const lost = chosen && outOfReachWords(tasks)
  const row = 'flex cursor-pointer items-center gap-3 rounded-lg px-1 py-2 hover:bg-surface-hover'
  return (
    <Modal
      open onClose={onClose} title={`Set the parent of ${tasks.length} task${tasks.length === 1 ? '' : 's'}`} maxWidth="max-w-xl" closeLabel="Close" bounded fullScreenBelow="sm"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!chosen} title={chosen ? undefined : 'Choose a parent first'} onClick={() => onPick(chosen === 'none' ? null : (chosen as ParentChoice).id)}>Set parent</Button>
        </div>
      }
    >
      <SearchField label="Name or key" value={typed} onChange={setTyped} className="w-full" inputProps={{ autoComplete: 'off' }} />
      <div className="mt-3 h-88 overflow-y-auto max-sm:h-auto">
        {failed ?? (!rows ? <p className="py-4 text-small text-text-muted">Loading…</p> : (
          <ul role="radiogroup" aria-label="Parent" className="divide-y divide-border-subtle">
            {!typed && (
              <li>
                <label className={row}>
                  <input type="radio" name="parent" className="size-4 shrink-0 accent-accent" checked={chosen === 'none'} onChange={() => setChosen('none')} />
                  <span className="text-small text-text-primary">No parent</span>
                </label>
              </li>
            )}
            {rows.map(t => (
              <li key={t.id}>
                <label className={row}>
                  <input type="radio" name="parent" className="size-4 shrink-0 accent-accent" checked={chosen !== null && chosen !== 'none' && chosen.id === t.id} onChange={() => setChosen(t)} />
                  <ParentWords task={t} />
                </label>
              </li>
            ))}
            {!rows.length && <li role="status" className="py-4 text-small text-text-muted">No task matches.</li>}
          </ul>
        ))}
      </div>
      <p className="mt-2 min-h-5 text-small text-text-muted">{[told.length > 0 && willSee(new Intl.ListFormat('en-GB').format(told)), lost].filter(Boolean).join(' ')}</p>
    </Modal>
  )
}
