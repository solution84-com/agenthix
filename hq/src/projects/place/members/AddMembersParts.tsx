/** What the tabs of Add members share: the dialog, a row to pick, and the list it is in. */
import type { ReactNode } from 'react'
import { Button, Modal, SegmentedControl } from '@agenthix/ui/primitives'

export type AddTab = 'people' | 'agents' | 'teams'
const TAB_WORD: Record<AddTab, string> = { people: 'People', agents: 'Agents', teams: 'Teams' }

/**
 * The dialog itself: what is added to, a tab each, the chosen tab's content, and Done. `bounded` keeps a tall one inside
 * the window, its title and Done in view while what is between them scrolls; on a phone it fills the screen.
 */
export function AddMembersFrame({ projectName, tab, tabs, onTab, onClose, bounded = false, children }: {
  projectName: string; tab: AddTab; tabs: AddTab[]; onTab: (tab: AddTab) => void; onClose: () => void; bounded?: boolean; children: ReactNode
}) {
  const done = <div className="flex justify-end"><Button variant="secondary" onClick={onClose}>Done</Button></div>
  return (
    <Modal open onClose={onClose} title={`Add to ${projectName}`} maxWidth="max-w-xl" bounded={bounded} fullScreenBelow={bounded ? 'sm' : undefined} footer={done}>
      <SegmentedControl kind="tabs" label="Add" className="mb-4" value={tab} onChange={onTab} options={tabs.map(t => ({ value: t, label: TAB_WORD[t] }))} />
      {children}
      {!bounded && <div className="mt-5">{done}</div>}
    </Modal>
  )
}

/** One row of every tab: a picture, a name and a line, and Add or Already here at the right. */
export function PickRow({ avatar, name, line, here, hereText = 'Already here', addLabel, onAdd, busy }: {
  avatar: ReactNode; name: string; line: string; here: boolean; hereText?: string; addLabel?: string; onAdd: () => void; busy: boolean
}) {
  return (
    <li className="flex items-center gap-3 px-1 py-2">
      <span className="shrink-0">{avatar}</span>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-body font-medium text-text-primary">{name}</b>
        <span className="block truncate text-small text-text-muted">{line}</span>
      </span>
      {here
        ? <span className="shrink-0 text-small text-text-muted">{hereText}</span>
        : <Button variant="secondary" size="sm" disabled={busy} aria-label={`Add ${name}`} onClick={onAdd}>{addLabel ?? 'Add'}</Button>}
    </li>
  )
}

export const PICK_LIST = 'max-h-[50vh] divide-y divide-border-subtle overflow-y-auto'
/** In place of the list: nothing read yet, or nothing that matches. */
export const noneToPick = (text: string) => <p className="py-4 text-small text-text-muted">{text}</p>
