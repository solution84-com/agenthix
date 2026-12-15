import {
  DAY_MS, dayOf, dayPx, dragPlan, formatDay, formatTime, moveStartTime, ms, percentAt, planBox, shortDay, sliceBox, trackPx, wordsBefore, type DragMode, type TimelineView,
} from './layout'
import { barTone, spreadTone } from './barStyle'
import { useChart } from './chartContext'
import { datesInWords, isLate, spreadOf } from './when'
import { useBarDrag } from './useBarDrag'
import { FOCUS_RING } from '../primitives/controlStyles'
import type { Instant, PlanChange, TimelineSlice, TimelineTaskData } from './types'

type Mode = DragMode | 'start-time'

export interface TaskBarProps {
  task: TimelineTaskData
  /** ▶ when its agent is set to start. */
  startAt?: Instant | null
  slices?: readonly TimelineSlice[]
  /** Absent: a plan cannot be dragged here. */
  onChangePlan?: (change: PlanChange) => void
  /** Absent: ▶ cannot be dragged here. */
  onChangeStart?: (at: Date) => void
  onOpen: () => void
}

/** About what "Late · 11 Dec" takes beside its mark. */
const DATE_PX = 96
const NO_SLICES: readonly TimelineSlice[] = []

/** The lighter bar: over its subtasks' dates, and to the middle of its own day where that comes before or after them. */
function spreadBox(view: TimelineView, span: { from: number; to: number }, own: number | null) {
  const start = Math.min(span.from, own ?? span.from)
  const finish = Math.max(span.to, own ?? span.to)
  const box = start === finish ? null : planBox(view, new Date(start), new Date(finish))
  if (!box) return null
  const halfDay = (DAY_MS / 2 / (view.to - view.from)) * 100
  const from = own === start && !box.clippedStart ? halfDay : 0
  const to = own === finish && !box.clippedEnd ? halfDay : 0
  return { ...box, left: box.left + from, width: Math.max(box.width - from - to, 0) }
}

/**
 * One task's row on the track, three things kept apart (adr-0098): its plan, ▶ for when its agent is set to start, and
 * the darker slices for the runs. The plan is a bar from its start to its due date, or a ◆ with the date where it has only
 * one; where it hasn't both, a lighter bar over its subtasks' dates, which runs to its own ◆ if it has one. Dragging it changes only the plan; dragging ▶
 * changes only the start time.
 */
export function TaskBar({ task, startAt: startTime, slices = NO_SLICES, onChangePlan, onChangeStart, onOpen }: TaskBarProps) {
  const { view, now, today, trackRef } = useChart()
  const span = spreadOf(task)
  const draggablePlan = !!onChangePlan && !!(task.start || task.due)

  const { drag, begin, onClick, onKeyDown } = useBarDrag<Mode>({
    trackRef, view,
    enabled: mode => (mode === 'start-time' ? !!onChangeStart && !!startTime : draggablePlan),
    onCommit: (mode, days) => {
      if (mode === 'start-time') { if (startTime) onChangeStart?.(moveStartTime(startTime, days)) }
      else {
        const next = dragPlan(task, mode, days)
        if (next) onChangePlan?.(next)
      }
    },
    onClick: onOpen,
  })

  const moved = drag && drag.mode !== 'start-time' ? dragPlan(task, drag.mode, drag.days) : null
  const planStart = moved?.planStart ?? task.start, planFinish = moved?.planFinish ?? task.due
  const only = planStart && planFinish ? null : planFinish ?? planStart
  const own = only ? dayOf(only) : null
  const spread = span && spreadBox(view, span, own)
  // Its one date; or, lighter, the one day its subtasks share.
  const alone = own ?? (span && span.from === span.to ? span.from : null)
  const box = planStart && planFinish ? planBox(view, planStart, planFinish) : null
  const late = isLate({ state: task.state, due: planFinish }, today)
  const tone = barTone(task)
  const markerAt = startTime ? (drag?.mode === 'start-time' ? moveStartTime(startTime, drag.days) : startTime) : null
  const markerPercent = markerAt ? percentAt(view, ms(markerAt)) : null
  const alonePx = alone === null ? -1 : dayPx(view, alone)
  // Before its mark where the chart ends too soon, or where its lighter bar starts there.
  const dateBefore = alone !== null && (wordsBefore(view, alonePx, DATE_PX) || (!!spread && own !== null && own < span!.from))

  const words = datesInWords({ ...task, start: planStart, due: planFinish }, today)
  const mark = {
    role: 'button', tabIndex: 0, title: `${task.title} · ${words}`, 'aria-label': `${task.title}, ${words}, open`,
    onPointerDown: begin('move'), onClick, onKeyDown,
  } as const
  const grab = draggablePlan ? 'cursor-grab touch-none' : 'cursor-pointer'

  return (
    <div className="relative h-8">
      {spread && (
        // With a ◆ of its own, that is what the keyboard and a screen reader reach: the bar only opens it too.
        <div
          {...(own === null ? mark : { 'aria-hidden': true, title: mark.title, onClick: onOpen })} data-testid={`spread-${task.id}`}
          className={`absolute top-1.5 h-5 cursor-pointer select-none rounded-md border opacity-60 ${spreadTone(task)} ${FOCUS_RING}`}
          style={{ left: `${spread.left}%`, width: `${spread.width}%` }}
        />
      )}
      {box && (
        <div
          {...mark} data-testid={`bar-${task.id}`}
          className={`absolute top-1.5 h-5 select-none overflow-hidden rounded-md border ${tone.bar} ${grab} ${FOCUS_RING}`}
          style={{ left: `${box.left}%`, width: `${box.width}%` }}
        >
          {draggablePlan && !box.clippedStart && (
            <span data-testid={`start-${task.id}`} className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize" onPointerDown={begin('start')} />
          )}
          {draggablePlan && !box.clippedEnd && (
            <span data-testid={`finish-${task.id}`} className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize" onPointerDown={begin('finish')} />
          )}
        </div>
      )}
      {box && late && !box.clippedEnd && planFinish && (
        <span aria-hidden className="pointer-events-none absolute top-2 ml-1.5 whitespace-nowrap text-micro leading-4 text-danger" style={{ left: `${box.left + box.width}%` }}>
          Late · {shortDay(planFinish)}
        </span>
      )}
      {alone !== null && alonePx >= 0 && alonePx < trackPx(view) && (
        <span
          {...mark} data-testid={`date-${task.id}`}
          className={`absolute top-1.5 z-[6] flex h-5 select-none items-center gap-1 whitespace-nowrap rounded-md bg-surface-1 px-0.5 text-micro ${own === null ? 'opacity-60' : ''} ${
            late ? 'text-danger' : 'text-text-primary'} ${grab} ${FOCUS_RING} ${
            dateBefore ? '-translate-x-full flex-row-reverse ml-2' : '-ml-2'}`}
          style={{ left: alonePx }}
        >
          {/* The ◆, drawn so that it is a little taller than the date's capitals in any font. */}
          <span data-testid="diamond" className={`mx-0.5 h-2 w-2 shrink-0 rotate-45 rounded-[1px] ${late ? 'bg-danger' : 'bg-accent'}`} />
          <span>{late ? `Late · ${shortDay(new Date(alone))}` : shortDay(new Date(alone))}</span>
        </span>
      )}
      {/* Work done is drawn where it happened: inside the plan's bar, or outside it when the run kept to no plan. */}
      {slices.map(s => {
        const slice = sliceBox(view, s.start, s.end, now)
        if (!slice) return null
        return (
          <span
            key={s.runId} data-testid="slice" title={`Work ${formatDay(s.start)}, ${formatTime(s.start)}`}
            className={`pointer-events-none absolute top-2 z-[5] h-4 rounded-sm ${s.status === 'FAILED' ? 'bg-danger' : tone.slice}`} style={{ left: `${slice.left}%`, width: `${slice.width}%` }}
          />
        )
      })}
      {markerPercent !== null && markerPercent >= 0 && markerPercent <= 100 && markerAt && (
        <span
          data-testid={`play-${task.id}`}
          title={`Starts ${formatDay(markerAt)}, ${formatTime(markerAt)}`}
          className={`absolute top-1.5 z-20 -ml-1.5 select-none text-small leading-5 text-text-primary ${startTime && onChangeStart ? 'cursor-ew-resize touch-none' : ''}`}
          style={{ left: `${markerPercent}%` }}
          onPointerDown={begin('start-time')}
        >
          ▶
        </span>
      )}
    </div>
  )
}
