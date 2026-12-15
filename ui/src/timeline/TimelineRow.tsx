import type { ReactNode } from 'react'
import { FOCUS_RING } from '../primitives/controlStyles'
import { useTimeline } from './chartContext'
import { dayOf, dayPx, formatDay, shortDay, spanBox, trackPx, wordsBefore } from './layout'
import type { Instant, TimelineSprintData } from './types'

/** The name column: the timeline sets how wide it is. */
export const NAME_COLUMN = 'sticky left-0 z-10 w-(--timeline-names) shrink-0 border-r border-border-subtle'

/** A step in for each row it stands under, to six deep: the names keep their room. */
const STEP = ['pl-2', 'pl-6', 'pl-10', 'pl-14', 'pl-18', 'pl-22', 'pl-24']
const PHONE_STEP = ['pl-1', 'pl-4', 'pl-7', 'pl-10', 'pl-12', 'pl-14', 'pl-16']

/**
 * One row: its name in the column at the left, and `track` on the chart. With no chart the name takes the width, and `end`
 * says in words what the chart would draw.
 */
export function TimelineRow({ depth = 0, name, track, end, marked = false, testId }: { depth?: number; name: ReactNode; track?: ReactNode; end?: ReactNode; /** Just made here. */ marked?: boolean; testId?: string }) {
  const { view } = useTimeline()
  const at = Math.min(depth, STEP.length - 1)
  return (
    <div data-testid={testId} data-depth={depth} className="group/row flex border-t border-border-subtle">
      <div className={`flex min-w-0 items-center gap-1.5 text-small ${marked ? 'bg-selected' : 'bg-surface-1'} ${view ? `${NAME_COLUMN} pr-2 ${STEP[at]}` : `relative min-h-11 flex-1 ${PHONE_STEP[at]}`}`}>{name}</div>
      {view ? <div className="relative min-h-8 min-w-0 flex-1">{track}</div> : end && <div className="flex shrink-0 items-center pl-2 pr-1 text-small">{end}</div>}
    </div>
  )
}

/** What stands across the whole timeline, such as a heading or a box: held at the left, however far the chart is scrolled. */
export function TimelineBand({ depth = 0, strong = false, children }: { depth?: number; strong?: boolean; children: ReactNode }) {
  const { view } = useTimeline()
  const at = Math.min(depth, STEP.length - 1)
  return (
    <div className={`border-t ${strong ? 'border-border bg-surface-2' : 'border-border-subtle bg-surface-1'}`}>
      <div className={`${view ? `sticky left-0 z-[2] w-(--timeline-view) pr-3 ${STEP[at]}` : PHONE_STEP[at]}`}>{children}</div>
    </div>
  )
}

/** Opens what stands under a row, or closes it; with nothing there, its room is kept. */
export function TimelineOpener({ label, open, onToggle }: { label: string; open: boolean | null; onToggle: () => void }) {
  if (open === null) return <span className="w-4 shrink-0" />
  return (
    <button
      type="button" aria-expanded={open} aria-label={label} title={open ? 'Hide what is under it' : 'Show what is under it'} onClick={onToggle}
      className={`relative -my-1 flex h-7 w-4 shrink-0 items-center justify-center rounded text-text-secondary after:absolute after:-inset-x-2 after:inset-y-0 hover:text-text-primary max-sm:after:-inset-3 ${FOCUS_RING}`}
    >
      <span aria-hidden>{open ? '▾' : '▸'}</span>
    </button>
  )
}

/** About what a date takes beside its flag. */
const DATE_PX = 70

/** A milestone's ⚑ on its date, for its own row's track. */
export function MilestoneFlag({ name, date }: { name: string; date: Instant }) {
  const { view } = useTimeline()
  if (!view) return null
  const at = dayPx(view, dayOf(date))
  if (at < 0 || at >= trackPx(view)) return null
  const said = `${name}, ${formatDay(date)}`
  return (
    <span
      role="img" aria-label={said} title={said} data-testid="milestone-flag"
      className={`absolute top-1 whitespace-nowrap bg-surface-1 text-small leading-6 text-text-secondary flex items-center gap-1 ${wordsBefore(view, at, DATE_PX) ? '-translate-x-full flex-row-reverse ml-1.5' : '-ml-1.5'}`}
      style={{ left: at }}
    >
      ⚑<span className="text-micro text-text-primary">{shortDay(date)}</span>
    </span>
  )
}

/** A milestone with the rows under it, its dashed line down through them on its date. */
export function MilestoneBlock({ date, children }: { date: Instant | null; children: ReactNode }) {
  const { view } = useTimeline()
  const at = view && date ? dayPx(view, dayOf(date)) : -1
  return (
    <div className="relative">
      {children}
      {view && at >= 0 && at < trackPx(view) && (
        <span aria-hidden data-testid="milestone-line" className="pointer-events-none absolute inset-y-0 z-[1] border-l border-dashed border-border-strong" style={{ left: `calc(var(--timeline-names) + ${at}px)` }} />
      )}
    </div>
  )
}

/** A project's sprints, as one row's track. */
export function SprintBars({ sprints }: { sprints: readonly TimelineSprintData[] }) {
  const { view } = useTimeline()
  return view && sprints.map((s) => {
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
  })
}

/** On a row with no date, held beside the names. */
export function NoDate() {
  return <span className="sticky left-[calc(var(--timeline-names)+0.75rem)] inline-block text-small leading-8 text-text-muted">No date</span>
}
