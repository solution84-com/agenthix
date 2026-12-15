import { useState } from 'react'
import { useQuery, findTasks } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { FoundTask } from '../../findTasks'
import { PickerList } from './PickerList'
import { TaskWords } from './TaskWords'
import { useSettled } from './usePicking'

/** A task to choose as a parent: as it was found, or one a list already names. */
export type ParentChoice = Pick<FoundTask, 'id' | 'key' | 'title'> & { type?: { name: string; kind: string } | null; project?: FoundTask['project'] }

/** What a list offers as a parent, as a choice. */
export const parentChoices = (parents: readonly { id: string; name: string; key?: string }[]): ParentChoice[] =>
  parents.map(p => ({ id: p.id, key: p.key ?? '', title: p.name }))

/**
 * Tasks to choose a parent from: `near`, the parents the list has, until something is typed; then whatever matches, in
 * any project whose tasks the person sees. `what`: the one task it is for, so what would make a circle isn't offered; or, for
 * several, the project of any, so what is private and what others read stay apart (access.md A15).
 */
export function useParentChoices(near: readonly ParentChoice[], what: { taskId?: string; projectId?: string } = {}) {
  const [typed, setTyped] = useState('')
  const text = useSettled(typed.trim())
  const searching = typed.trim() !== '' || near.length === 0
  const query = useQuery(findTasks, { as: 'parent', ...what, text }, { enabled: searching && (text !== '' || typed.trim() === ''), keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The tasks' })
  const found: FoundTask[] | undefined = query.data
  const choices: readonly ParentChoice[] | undefined = searching ? found : near
  return { typed, setTyped, choices, failed: searching && read.failedWithoutData ? read.nudge : undefined }
}

export function ParentWords({ task: t }: { task: ParentChoice }) {
  if (t.project) return <TaskWords task={{ key: t.key, title: t.title, type: t.type ?? null, project: t.project }} />
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-small font-medium text-text-primary" title={t.title}>{t.title}</span>
      <span className="mt-0.5 block text-micro font-normal text-text-muted">{t.key}</span>
    </span>
  )
}

/** The Parent filter of a list or a board: a search, over the parents it has first (tasks.md T22). */
export function ParentSearch({ near, onPick, onClose, clear }: {
  near: readonly ParentChoice[]
  onPick: (parent: { id: string; key: string; name: string }) => void
  onClose: () => void
  clear?: { words: string; onClear: () => void }
}) {
  const { typed, setTyped, choices, failed } = useParentChoices(near)
  return (
    <PickerList
      label="Parent" searchLabel="Name or key" typed={typed} onTyped={setTyped} onClose={onClose} clear={clear} failed={failed} empty="No task matches."
      choices={choices?.map(t => ({ id: t.id, words: <ParentWords task={t} /> }))}
      onPick={id => { const t = choices!.find(c => c.id === id)!; onPick({ id, key: t.key, name: t.title }) }}
    />
  )
}
