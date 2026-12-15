import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { TimelineContext } from './chartContext'
import {
  chartView, dayAtScroll, DAY_MS, dayOf, formatDay, isoDay, NAME_DEFAULT_PX, nameWidth, percentAt, PX_PER_DAY, scrollToDay, STEP_DAYS, todayUtc, trackPx, withinReach, type TimelineView,
} from './layout'
import { NameEdge } from './NameEdge'
import { NAME_COLUMN } from './TimelineRow'
import { TimelineTools } from './TimelineTools'
import type { DaySpan, TimelineScale } from './types'

/** Below this width the rows stand without the chart. A page that keeps 600 px beside a panel keeps its chart. */
export const CHART_FROM_PX = 540
/** How long the chart rests before the day at its left edge is told. */
const SETTLED_MS = 400

export interface TimelineChartProps {
  /** What it is of, for a screen reader. */
  label: string
  scale: TimelineScale
  onScale: (scale: TimelineScale) => void
  now: Date
  /** What is known when it opens; what is read later is added by `useCovered`. */
  covers: DaySpan | null
  /** The day at the left edge to open on, `YYYY-MM-DD`; none, today near the left. */
  from?: string
  /** Told once the chart has been moved, with that day; undefined back at today. */
  onFrom?: (day: string | undefined) => void
  /** How wide the person has made the name column, and what keeps it: `save` at the end of a drag. */
  namePx?: number
  onNamePx?: (width: number, save: boolean) => void
  /** `auto` follows the width; the others force one. */
  layout?: 'auto' | 'chart' | 'rows'
  children: ReactNode
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => setWidth(el.getBoundingClientRect().width)
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

const placed = (view: TimelineView, c: { start: number; end: number }) => ({ left: `${percentAt(view, c.start)}%`, width: `${percentAt(view, c.end) - percentAt(view, c.start)}%` })

/**
 * The months and days over the chart. It stands outside what scrolls sideways, so that it stays in sight at the top as the page
 * is scrolled down (RD19c), and is moved along with the chart (`follow`).
 */
function Header({ view, width, today, headRef }: { view: TimelineView; width: number; /** Where today is, in percent. */ today: number; headRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={headRef} aria-hidden data-testid="timeline-header" className="sticky top-0 z-[2] overflow-hidden border-b border-border bg-surface-1">
      <div className="relative" style={{ width }}>
        <div className="absolute inset-y-0 left-(--timeline-names) right-0">
          {view.columns.map(c => <span key={c.start} className={`absolute inset-y-0 border-l border-border-subtle ${c.weekend ? 'bg-surface-2/60' : ''}`} style={placed(view, c)} />)}
          {today >= 0 && today <= 100 && <span className="absolute inset-y-0 w-px bg-accent" style={{ left: `${today}%` }} />}
        </div>
        <div className="flex">
          <div className={`${NAME_COLUMN} bg-surface-1`} />
          <div className="relative h-5 flex-1">
            {view.groups.map(g => <span key={g.start} className="absolute truncate border-l border-border-subtle pl-1 text-micro font-medium text-text-muted" style={placed(view, g)}>{g.label}</span>)}
          </div>
        </div>
        <div className="flex">
          <div className={`${NAME_COLUMN} bg-surface-1`} />
          <div className="relative h-6 flex-1">
            {view.columns.map(c => <span key={c.start} className={`absolute truncate text-center text-micro ${c.weekend ? 'text-text-muted' : 'text-text-secondary'}`} style={placed(view, c)}>{c.label}</span>)}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The days known over everything that was read, whatever was read last. */
function useCover(covers: DaySpan | null): [{ from: number; to: number } | null, (key: string, days: DaySpan | null) => void] {
  const [later, setLater] = useState<ReadonlyMap<string, DaySpan>>(new Map())
  const cover = useCallback((key: string, days: DaySpan | null) => setLater((now) => {
    const known = now.get(key)
    if (days ? known?.from === days.from && known?.to === days.to : !known) return now
    const next = new Map(now)
    if (days) next.set(key, days)
    else next.delete(key)
    return next
  }), [])
  const spans = [...(covers ? [covers] : []), ...later.values()].map(s => ({ from: dayOf(s.from), to: dayOf(s.to) + DAY_MS }))
  return [spans.length === 0 ? null : { from: Math.min(...spans.map(s => s.from)), to: Math.max(...spans.map(s => s.to)) }, cover]
}

/**
 * Rows over dates (roadmap.md RD19): the names at the left, held there, and beside them a chart that covers every day
 * known, scrolls sideways across them and opens at today. `children` are its rows (`TimelineRow`, `TimelineBand`), which
 * stay as they are, open or closed, while the chart's width changes, and without the chart where there is no room for one.
 */
export function TimelineChart({ label, scale, onScale, now, covers, from, onFrom, namePx: chosenPx, onNamePx, layout = 'auto', children }: TimelineChartProps) {
  const [wrapRef, width] = useWidth()
  const [known, cover] = useCover(covers)
  const [leftDay, setLeftDay] = useState<number | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null), headRef = useRef<HTMLDivElement>(null)
  const positionedFor = useRef<TimelineScale | null>(null)
  const leftDayRef = useRef<number | null>(null)
  const today = todayUtc(now), at = now.getTime()
  const { known: near, cut } = withinReach(known, today)
  const nearFrom = near?.from ?? null, nearTo = near?.to ?? null
  const hasChart = layout === 'chart' || (layout === 'auto' && !(width !== null && width > 0 && width < CHART_FROM_PX))
  const view = useMemo(
    () => (hasChart ? chartView(scale, nearFrom !== null && nearTo !== null ? { from: nearFrom, to: nearTo } : null, today, width ?? 960) : null),
    [hasChart, scale, nearFrom, nearTo, today, width],
  )
  const namePx = nameWidth(chosenPx ?? NAME_DEFAULT_PX, width ?? 960)
  const frame = useMemo(() => ({ view, now: at, today, trackRef, cover }), [view, at, today, cover])
  const viewport = () => scrollerRef.current?.clientWidth || width || 0
  const homeOf = (v: TimelineView) => scrollToDay(v, today, viewport(), namePx)
  const leftOf = (v: TimelineView, day: number) => Math.max(0, Math.round(((day - v.from) / DAY_MS) * PX_PER_DAY[scale]))

  const follow = () => { if (headRef.current && scrollerRef.current) headRef.current.scrollLeft = scrollerRef.current.scrollLeft }

  // Opening, and a new scale, scroll to today, or to the day asked for; a range that grows, and a width that changes, keep the day at the left edge where it was.
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el || !view || width === null) return
    const opening = positionedFor.current === null
    const asked = opening && from ? Date.parse(`${from}T00:00:00Z`) : NaN
    const left = !Number.isNaN(asked) ? leftOf(view, asked)
      : positionedFor.current !== scale || leftDayRef.current === null ? homeOf(view) : leftOf(view, leftDayRef.current)
    el.scrollLeft = left
    follow()
    positionedFor.current = scale
    leftDayRef.current = dayAtScroll(view, left)
    setLeftDay(leftDayRef.current)
  }, [view, width === null]) // eslint-disable-line react-hooks/exhaustive-deps -- only what moves the chart under the person

  const told = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const tell = useRef(onFrom)
  tell.current = onFrom
  useEffect(() => () => clearTimeout(told.current), [])
  const onScroll = () => {
    const el = scrollerRef.current
    if (!el || !view) return
    follow()
    const day = dayAtScroll(view, el.scrollLeft)
    if (day === leftDayRef.current) return
    leftDayRef.current = day
    setLeftDay(day)
    clearTimeout(told.current)
    told.current = setTimeout(() => tell.current?.(day === dayAtScroll(view, homeOf(view)) ? undefined : isoDay(day)), SETTLED_MS)
  }
  const scrollTo = (left: number) => {
    const el = scrollerRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: 'smooth' })
    else el.scrollLeft = left
  }
  const visibleDays = Math.max(1, Math.round((viewport() - namePx) / PX_PER_DAY[scale]))
  const todayPercent = view && percentAt(view, today)

  return (
    <div ref={wrapRef}>
      {view && (
        <TimelineTools
          scale={scale} onScale={onScale} onStep={d => scrollTo((scrollerRef.current?.scrollLeft ?? 0) + d * STEP_DAYS[scale] * PX_PER_DAY[scale])} onToday={() => scrollTo(homeOf(view))}
          rangeText={leftDay === null ? '' : `${formatDay(leftDay)} – ${formatDay(leftDay + (visibleDays - 1) * DAY_MS)}`}
        />
      )}
      {cut && view && <p className="pb-2 text-small text-text-muted">Some dates are further off than this can show.</p>}
      <div className="relative" style={{ '--timeline-names': `${namePx}px`, '--timeline-view': width ? `${width}px` : '100%' } as CSSProperties}>
        {view && <Header view={view} width={namePx + trackPx(view)} today={percentAt(view, today)} headRef={headRef} />}
        <div ref={scrollerRef} role="region" aria-label={label} className={view ? 'overflow-x-auto' : ''} onScroll={onScroll} data-testid="timeline-scroller">
          <div className="relative border-b border-border" style={view ? { width: namePx + trackPx(view) } : undefined}>
            {view && (
              <div className="pointer-events-none absolute inset-y-0 left-(--timeline-names) right-0 z-0" ref={trackRef} data-testid="timeline-track" aria-hidden>
                {view.columns.map(c => <span key={c.start} className={`absolute inset-y-0 border-l border-border-subtle ${c.weekend ? 'bg-surface-2/60' : ''}`} style={placed(view, c)} />)}
                {todayPercent !== null && todayPercent >= 0 && todayPercent <= 100 && <span data-testid="today-line" className="absolute inset-y-0 w-px bg-accent" style={{ left: `${todayPercent}%` }} />}
              </div>
            )}
            <div className="relative z-[1]"><TimelineContext value={frame}>{children}</TimelineContext></div>
          </div>
        </div>
        {view && onNamePx && <NameEdge width={namePx} max={nameWidth(Infinity, width ?? 960)} onWidth={onNamePx} />}
      </div>
    </div>
  )
}
