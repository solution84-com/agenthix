import { memo, type ReactNode } from 'react'
import { FOCUS_RING } from '../primitives/controlStyles'
import { TaskTypePill } from '../tasks/TaskTypePill'
import { formatDay, ms, percentAt, spanBox, type TimelineView } from './layout'
import { TaskBar, type TaskBarProps } from './TaskBar'
import { slicesFor, type TimelineRow } from './rows'
import type { TimelineData, TimelineTaskData } from './types'

type Shared = Pick<TaskBarProps, 'view' | 'now' | 'trackRef' | 'onChangePlan' | 'onChangeStartTime' | 'onOpen'>

const LABEL = 'sticky left-0 z-10 flex h-8 w-56 shrink-0 items-center gap-1.5 bg-surface-1 px-3 text-small'

/** A step in for each parent it stands under, to three deep: the names keep their room. */
const STEP = ['', 'pl-8', 'pl-13', 'pl-18']

function Row({ label, depth = 0, children }: { label: ReactNode; depth?: number; children?: ReactNode }) {
  return (
    <div className="flex border-t border-border-subtle">
      <div className={`${LABEL} ${STEP[Math.min(depth, STEP.length - 1)]}`}>{label}</div>
      <div className="relative min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** Opens a parent, or closes it: its subtasks are drawn under it. */
function Opener({ name, open, onToggle }: { name: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button" aria-expanded={open} aria-label={`Subtasks of ${name}`} title={open ? 'Hide its subtasks' : 'Show its subtasks'} onClick={onToggle}
      className={`-my-1 flex h-7 w-4 shrink-0 items-center justify-center rounded text-text-secondary hover:text-text-primary ${FOCUS_RING}`}
    >
      <span aria-hidden>{open ? '▾' : '▸'}</span>
    </button>
  )
}

/** A row's name, after its type where the row doesn't stand among those of one type. */
function Name({ task, typed, strong = false }: { task: TimelineTaskData; typed: boolean; strong?: boolean }) {
  return (
    <>
      {typed && task.type && <TaskTypePill name={task.type.name} kind={task.type.kind} />}
      <span className={`min-w-0 truncate ${strong ? 'font-medium' : ''}`} title={task.title}>{task.title}</span>
    </>
  )
}

function RowViewImpl({ row, data, onToggleLane, onToggleParent, ...shared }: Shared & {
  row: TimelineRow
  data: TimelineData
  onToggleLane: (laneId: string) => void
  onToggleParent: (parentId: string) => void
}) {
  const { view } = shared
  switch (row.kind) {
    case 'lane':
      return (
        <div className="flex border-t border-border bg-surface-2">
          <button
            type="button" aria-expanded={!row.folded} onClick={() => onToggleLane(row.lane.id)}
            className="sticky left-0 z-10 flex w-56 shrink-0 items-center gap-1 bg-surface-2 px-3 text-left text-small font-medium leading-8 text-text-primary"
          >
            <span aria-hidden>{row.folded ? '▸' : '▾'}</span>
            <TaskTypePill name={row.lane.name} kind={row.lane.kind} />
          </button>
          <span className="flex-1 px-2 text-micro leading-8 text-text-muted">
            {row.lane.backlogCount > 0 ? `Backlog ${row.lane.backlogCount}` : ''}
          </span>
        </div>
      )
    case 'sprints':
      return (
        <Row label={<span className="text-text-muted">Sprints</span>}>
          <div className="relative h-8">
            {row.sprints.map(s => {
              const box = spanBox(view, s.startDate, s.finishDate)
              if (!box) return null
              return (
                <span
                  key={s.id} title={`${s.label} · ${formatDay(s.startDate)} to ${formatDay(s.finishDate)}`}
                  className={`absolute top-1 flex h-6 items-center overflow-hidden rounded-md border px-2 text-micro ${
                    s.finishedAt ? 'border-border bg-surface-2 text-text-muted' : 'border-border-strong bg-selected text-text-primary'}`}
                  style={{ left: `${box.left}%`, width: `${box.width}%` }}
                >
                  <span className="truncate">{s.label}</span>
                </span>
              )
            })}
          </div>
        </Row>
      )
    case 'parent':
      return (
        <Row label={<>{row.open !== null && <Opener name={row.parent.title} open={row.open} onToggle={() => onToggleParent(row.parent.id)} />}<Name task={row.parent} typed={row.typed} strong /></>} depth={row.depth}>
          <TaskBar task={row.parent} slices={slicesFor(data, row.parent.id)} {...shared} />
        </Row>
      )
    case 'task':
      return (
        <Row label={<Name task={row.task} typed={row.typed} />} depth={row.depth}>
          <TaskBar task={row.task} slices={slicesFor(data, row.task.id)} {...shared} />
        </Row>
      )
    case 'milestone': {
      const p = percentAt(view, ms(row.milestone.date))
      return (
        <Row label={<span className="truncate font-medium" title={row.milestone.name}>⚑ {row.milestone.name}</span>}>
          <div className="relative h-8">
            {p >= 0 && p <= 100 && (
              <span
                data-testid={`milestone-${row.milestone.id}`} title={`${row.milestone.name}, ${formatDay(row.milestone.date)}`}
                className="absolute top-1 -ml-1.5 whitespace-nowrap text-small leading-6 text-text-secondary" style={{ left: `${p}%` }}
              >
                ⚑ <span className="text-micro text-text-secondary">{formatDay(row.milestone.date)}</span>
              </span>
            )}
          </div>
        </Row>
      )
    }
    case 'heading':
      return <div className="border-t border-border-subtle pt-2 text-micro font-medium uppercase tracking-wide text-text-muted"><span className="sticky left-0 inline-block px-3">{row.label}</span></div>
    case 'empty':
      // Held at the left like the row labels, so it stays readable however far the chart is scrolled.
      return <div className="border-t border-border-subtle"><span className="sticky left-0 inline-block px-3 py-2 text-small text-text-muted">{row.label}</span></div>
  }
}


/** Memoised: scrolling re-renders the chart's frame, not every row of it. */
export const TimelineRowView = memo(RowViewImpl)
