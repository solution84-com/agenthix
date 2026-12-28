import { useRef, type CSSProperties } from 'react'
import { Check, Folder, GripVertical } from 'lucide-react'
import { FOCUS_RING } from '../primitives/controlStyles'
import { ProgressRing } from './TaskMarks'
import { WaitsForMark } from './waitsFor'
import { TaskTypePill } from './TaskTypePill'
import { AgentMark, ColumnChip, DueMark, OwnerMark, ParentCell, ParentFact, PriorityMark, TaskSprintTag } from './TaskListCells'
import { fieldIdOf } from './taskListColumns'
import type { TaskListColumn, TaskListKind, TaskListRow as Row } from './taskListTypes'

/** How long a touch is held before it starts selecting (the phone's way in to selection mode). */
const LONG_PRESS_MS = 500

export interface RowSelection {
  /** Some line is ticked: a tap on a line ticks it, in place of opening it. */
  selecting: boolean
  selected: boolean
  /** The tick box shows on a narrow line too (the planning view, and while lines are being ticked); a wide one always has it. */
  showBox: boolean
  onToggle: () => void
  /** A touch held on the line: selection mode starts with it ticked. */
  onLongPress: () => void
}

export interface TaskListRowProps {
  row: Row
  kind: TaskListKind
  now: Date
  /** The wide line's columns, in order (Fields ▾). */
  columns: readonly TaskListColumn[]
  onOpen: (row: Row) => void
  /** A click on a ringed avatar: the run. */
  onOpenRun?: (row: Row) => void
  /** Opens its parent, from the Parent column. */
  onOpenParent?: (key: string) => void
  selection?: RowSelection
  /** Dragged to change the rank (sorted by Rank, for someone who may): the handle and the drop target's props. */
  drag?: { handle: Record<string, unknown>; setRowRef: (el: HTMLElement | null) => void; setHandleRef: (el: HTMLElement | null) => void; style?: CSSProperties; over: boolean }
}

function Cell({ column, row, now, onOpenRun, onOpenParent }: { column: TaskListColumn; row: Row; now: Date } & Pick<TaskListRowProps, 'onOpenRun' | 'onOpenParent'>) {
  const fieldId = fieldIdOf(column)
  if (fieldId) {
    const value = row.fields[fieldId]
    return <span title={value?.name} className={`block truncate text-small ${value ? 'text-text-secondary' : 'text-text-muted'}`}>{value?.name ?? '—'}</span>
  }
  switch (column) {
    case 'column': return <div className="flex min-w-0"><ColumnChip name={row.column.name} /></div>
    case 'parent': return <ParentCell parent={row.parent} onOpen={onOpenParent} />
    case 'owner': return row.owner ? <OwnerMark owner={row.owner} /> : null
    case 'agent': return <AgentMark row={row} wide onOpenRun={onOpenRun} />
    case 'due': return <DueMark row={row} now={now} dash />
    case 'sprint': return row.sprint ? <div className="flex min-w-0"><TaskSprintTag name={row.sprint.name} /></div> : <span className="text-small text-text-muted">—</span>
    case 'priority': return <div><PriorityMark priority={row.priority} /></div>
    default: return null
  }
}

function TickBox({ selection, label }: { selection: RowSelection; label: string }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={selection.selected} aria-label={`Select ${label}`} onClick={selection.onToggle}
      className={`relative z-10 -m-1 ${selection.showBox ? 'flex' : 'hidden @2xl:flex'} h-6 w-6 shrink-0 items-center justify-center rounded-md max-sm:-m-2.5 max-sm:h-11 max-sm:w-11 ${FOCUS_RING}`}
    >
      <span aria-hidden className={`flex h-4 w-4 items-center justify-center rounded border ${selection.selected ? 'border-accent bg-accent text-on-accent' : 'border-border-strong bg-surface-1'}`}>
        {selection.selected && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  )
}

/**
 * What stands under a task's name, in one order in every list, wide and narrow (T22b): type, key, subtasks done, whom it waits for, project
 * (Your tasks), High priority, sprint. What doesn't apply is left out. The project and the sprint give way first.
 */
function RowFacts({ row, kind }: { row: Row; kind: TaskListKind }) {
  return (
    <div data-testid="row-facts" className="flex min-w-0 items-center gap-1.5 overflow-hidden text-micro text-text-muted">
      <TaskTypePill name={row.type.name} kind={row.type.kind} />
      <span className="shrink-0">{row.key}</span>
      {row.progress && <ProgressRing done={row.progress.done} total={row.progress.total} />}
      <WaitsForMark waitsFor={row.waitsFor} className="shrink" />
      {kind === 'mine' && (
        <span data-testid="row-project" title={row.project.name} className="inline-flex min-w-0 items-center gap-1 font-medium text-text-secondary">
          <Folder size={12} aria-hidden className="shrink-0" /><span className="truncate">{row.project.name}</span>
        </span>
      )}
      {row.priority === 'HIGH' && <PriorityMark priority={row.priority} />}
      {row.sprint && <TaskSprintTag name={row.sprint.name} />}
    </div>
  )
}

/**
 * One task on a list (T2): its title, then its facts (`RowFacts`). On a wide list each chosen column stands beside it
 * (Status by name, the agent with the run as its ring, Due). Narrower, its status, its parent and its owner
 * where those are chosen columns, its agent's avatar and its date are a line of their own. No run words and no
 * run buttons: what an agent is doing is the ring (D18), and running is on a board or a task (D6). The title is the
 * button that opens the task, stretched over the line; while lines are ticked, it ticks this one instead.
 */
export function TaskListRow(props: TaskListRowProps) {
  const { row, kind, now, columns, selection, drag } = props
  const press = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressed = useRef(false)
  const cancelPress = () => { if (press.current) clearTimeout(press.current); press.current = null }
  const showBox = !!selection?.showBox
  const tinted = selection?.selected

  const open = () => {
    if (pressed.current) { pressed.current = false; return }
    if (selection?.selecting) selection.onToggle()
    else props.onOpen(row)
  }

  return (
    <li
      ref={drag?.setRowRef}
      style={drag?.style}
      className={`group relative ${drag?.over ? 'shadow-[inset_0_2px_0_var(--color-accent)]' : ''}`}
      onPointerDown={e => {
        pressed.current = false
        if (e.pointerType !== 'touch' || !selection || selection.selecting) return
        cancelPress()
        press.current = setTimeout(() => { pressed.current = true; selection.onLongPress() }, LONG_PRESS_MS)
      }}
      onPointerUp={cancelPress} onPointerCancel={cancelPress} onPointerLeave={cancelPress} onPointerMove={e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 4) cancelPress() }}
      onContextMenu={e => { if (selection && pressed.current) e.preventDefault() }}
    >
      {drag && (
        <button
          type="button" ref={drag.setHandleRef} {...drag.handle} aria-label={`Move ${row.key} in the order`}
          className={`absolute -left-3.5 top-1/2 z-10 hidden -translate-y-1/2 cursor-grab rounded text-text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 @2xl:block ${FOCUS_RING}`}
        >
          <GripVertical size={14} aria-hidden />
        </button>
      )}
      <div
        data-testid="task-line" data-ticked={tinted || undefined}
        className={`relative -mx-2 grid items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 max-sm:min-h-11 ${tinted ? 'bg-selected' : 'hover:bg-surface-hover'} ${showBox ? 'grid-cols-[24px_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]'} @2xl:[grid-template-columns:var(--task-wide)] @4xl:[grid-template-columns:var(--task-widest)]`}
      >
        {selection && <TickBox selection={selection} label={row.title} />}
        <div className="min-w-0">
          <button
            type="button" onClick={open} aria-pressed={selection?.selecting ? selection.selected : undefined}
            className="block max-w-full truncate text-left text-body font-medium text-text-primary focus-visible:outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-accent"
          >
            {row.title}
          </button>
          <div className="mt-0.5 hidden @2xl:block"><RowFacts row={row} kind={kind} /></div>
          <div data-testid="line-narrow" className="mt-1 space-y-1.5 @2xl:hidden">
            <RowFacts row={row} kind={kind} />
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex min-w-0 shrink-0"><ColumnChip name={row.column.name} /></span>
              {row.parent && columns.includes('parent') && <ParentFact name={row.parent.name} />}
              {row.owner && columns.includes('owner') && <OwnerMark owner={row.owner} named />}
              {(row.agent || row.connectedAgent) && <AgentMark row={row} wide={false} onOpenRun={props.onOpenRun} />}
              <span className="ml-auto shrink-0"><DueMark row={row} now={now} dash={false} /></span>
            </div>
          </div>
        </div>
        {columns.map(c => (
          <div key={c} className="hidden min-w-0 @2xl:block">
            <Cell column={c} row={row} now={now} onOpenRun={props.onOpenRun} onOpenParent={props.onOpenParent} />
          </div>
        ))}
      </div>
    </li>
  )
}
