import { createContext, useContext, useEffect, type RefObject } from 'react'
import type { TimelineView } from './layout'
import type { DaySpan } from './types'

export interface TimelineFrame {
  /** Null where there is no chart, on a phone: each row then says its dates in words. */
  view: TimelineView | null
  now: number
  /** Today, as a UTC day. */
  today: number
  /** Measured as a bar is dragged. */
  trackRef: RefObject<HTMLElement | null>
  /** The chart reaches over these days for as long as what is known by `key` is there. */
  cover: (key: string, days: DaySpan | null) => void
}

export const TimelineContext = createContext<TimelineFrame | null>(null)

export function useTimeline(): TimelineFrame {
  const frame = useContext(TimelineContext)
  if (!frame) throw new Error('A timeline row is drawn inside a TimelineChart')
  return frame
}

/** For what is drawn only where there is a chart. */
export function useChart(): TimelineFrame & { view: TimelineView } {
  const { view, ...frame } = useTimeline()
  if (!view) throw new Error('There is no chart here')
  return { ...frame, view }
}

/** Keeps days that were read by themselves, such as a row's that was opened, within the chart. */
export function useCovered(key: string, days: DaySpan | null | undefined): void {
  const { cover } = useTimeline()
  const from = days ? String(days.from) : null, to = days ? String(days.to) : null
  useEffect(() => {
    cover(key, from === null || to === null ? null : { from, to })
    return () => cover(key, null)
  }, [cover, key, from, to])
}
