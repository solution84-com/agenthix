import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown, GripVertical, X } from 'lucide-react'
import { CONTROL_HEIGHT, FOCUS_RING } from '../primitives/controlStyles'
import { SearchField } from '../primitives/FilterControls'
import { MenuHeading, PLAIN_TRIGGER, PopSheet } from '../primitives/Menus'
import { FILTER_PILL } from '../primitives/AddFilterMenu'
import { Button } from '../primitives/Button'
import { BoardMenuItems, type BoardMenuItem } from './CardMenu'

/** One of the board's filters: its name, what it is set to (null: not set), and its choices. */
export interface BoardFilterControl {
  id: string
  /** "Sprint". */
  label: string
  /** "Current sprint"; null while it is not set. */
  value: string | null
  choices: BoardMenuItem[]
  /** Draws what it is chosen from, in place of `choices`: a search. */
  panel?: (close: () => void) => ReactNode
  onClear: () => void
}

// As on the Tasks list: the pickers are plain text (a label and a chevron); a filter in use is a chip with its ✕.
const CONTROL = `${CONTROL_HEIGHT} shrink-0 ${PLAIN_TRIGGER}`

/** A control that opens a menu under it. */
function MenuButton({ menuLabel, heading, items, panel, className, children, width, align = 'left' }: {
  menuLabel: string
  heading: string
  items: BoardMenuItem[]
  panel?: BoardFilterControl['panel']
  className: string
  children: ReactNode
  width?: string
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)
  return (
    <div className="relative">
      <button ref={button} type="button" aria-haspopup={panel ? 'dialog' : 'menu'} aria-expanded={open} onClick={() => setOpen(!open)} className={className}>
        {children}
      </button>
      {open && (
        <PopSheet label={menuLabel} onClose={close} align={align} width={width} role={panel ? 'dialog' : 'menu'}>
          {panel
            // A search takes the focus as it opens, so the button has it back from here.
            ? <><MenuHeading label={heading} />{panel(() => { close(); button.current?.focus() })}</>
            : <BoardMenuItems heading={heading} items={items} onClose={close} />}
        </PopSheet>
      )}
    </div>
  )
}

/** A filter: a button while it is not set; set, a chip with ✕ (B5). One button throughout, so it keeps the focus as it is set. */
function FilterPill({ f }: { f: BoardFilterControl }) {
  return (
    <span className={f.value ? `${FILTER_PILL} whitespace-nowrap pr-1` : 'contents'}>
      <MenuButton menuLabel={f.label} heading={f.label} items={f.choices} panel={f.panel} className={f.value ? `flex h-full items-center rounded-full pl-3 ${FOCUS_RING}` : CONTROL}>
        {f.value
          ? <><span className="text-text-muted">{f.label}:</span>&nbsp;<span className="max-w-64 truncate max-sm:max-w-48">{f.value}</span></>
          : <>{f.label}<ChevronDown size={14} aria-hidden className="text-text-muted" /></>}
      </MenuButton>
      {f.value && (
        <button
          type="button" aria-label={`Clear ${f.label}`} title={`Clear ${f.label}`} onClick={f.onClear}
          className={`flex h-7 w-7 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-pressed hover:text-text-primary ${FOCUS_RING}`}
        >
          <X size={13} aria-hidden />
        </button>
      )}
    </span>
  )
}

/** The order of the cards, said where Sort would be: the project's one rank (D14), changed by dragging, for who may. */
export function ManualOrderNote({ mayDrag = true }: { mayDrag?: boolean }) {
  return (
    <span title={`Cards are in the project's one order.${mayDrag ? ' Drag a card to change it.' : ''}`} className="inline-flex items-center gap-1.5 whitespace-nowrap text-small text-text-muted">
      <GripVertical size={14} aria-hidden />
      Manual order
    </span>
  )
}

/**
 * A view changed from what was saved: says so, with Reset, Save as new board… and Save changes. On a built-in board,
 * or where what it groups by changed, Save changes is greyed and says why.
 */
export function ViewChangedControls({ builtIn, saveChangesWhy, onReset, onSaveAsNew, onSaveChanges }: {
  builtIn: boolean
  saveChangesWhy: string | null
  onReset: () => void
  onSaveAsNew: () => void
  onSaveChanges: () => void
}) {
  return (
    <>
      <span className="whitespace-nowrap text-small text-text-muted">Changed from the {builtIn ? 'built-in' : 'saved'} board</span>
      <Button variant="secondary" onClick={onReset}>Reset</Button>
      <Button variant="secondary" onClick={onSaveAsNew}>Save as new board…</Button>
      <Button variant="secondary" disabled={!!saveChangesWhy} title={saveChangesWhy ?? undefined} onClick={onSaveChanges}>Save changes</Button>
    </>
  )
}

/**
 * The board's toolbar (B5, D3): Columns (one control, four ways to plan), the filters as pills, search, and at the
 * right the order or, once the view is changed, the saving controls.
 */
export function BoardToolbar({ columnsLabel, columns, filters, search, onSearch, end }: {
  /** "Bug's columns", "Task state". */
  columnsLabel: string
  columns: BoardMenuItem[]
  filters: BoardFilterControl[]
  search: string
  onSearch: (search: string) => void
  end: ReactNode
}) {
  return (
    <div role="toolbar" aria-label="Columns, filters and search" className="flex flex-wrap items-center gap-2 border-b border-border-subtle px-6 py-4">
      <MenuButton menuLabel="Columns" heading="Columns" items={columns} className={CONTROL} width="sm:w-80">
        Columns:&nbsp;<b className="font-medium text-text-primary">{columnsLabel}</b>
        <ChevronDown size={14} aria-hidden className="text-text-muted" />
      </MenuButton>
      {filters.map(f => <FilterPill key={f.id} f={f} />)}
      <SearchField label="Search this board" value={search} onChange={onSearch} className="min-w-[180px] max-w-[320px] flex-1" />
      <div className="ml-auto flex flex-wrap items-center gap-2">{end}</div>
    </div>
  )
}
