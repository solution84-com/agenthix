import { SCALE_LABEL, type TimelineScale } from './types'
import { SegmentedControl } from '../primitives/SegmentedControl'
import { BUTTON_SECONDARY } from '../primitives/buttonStyles'

const BUTTON = `rounded-lg px-2.5 py-1 text-small ${BUTTON_SECONDARY}`

/** What moves the chart, in a piece of its own above it: Week, Month and Quarter, back, Today and on, and the days in view. */
export function TimelineTools({ scale, onScale, onStep, onToday, rangeText }: {
  scale: TimelineScale
  onScale: (scale: TimelineScale) => void
  onStep: (direction: 1 | -1) => void
  onToday: () => void
  /** The days in view, as words. */
  rangeText: string
}) {
  return (
    <div role="toolbar" aria-label="Dates in view" className="flex flex-wrap items-center gap-2 pb-3">
      <SegmentedControl<TimelineScale> label="Scale" value={scale} onChange={onScale} options={(Object.keys(SCALE_LABEL) as TimelineScale[]).map(value => ({ value, label: SCALE_LABEL[value] }))} />
      <div className="inline-flex items-center gap-1">
        <button type="button" className={BUTTON} aria-label="Back" onClick={() => onStep(-1)}>‹</button>
        <button type="button" className={BUTTON} onClick={onToday}>Today</button>
        <button type="button" className={BUTTON} aria-label="Forward" onClick={() => onStep(1)}>›</button>
      </div>
      <span className="text-small text-text-secondary">{rangeText}</span>
    </div>
  )
}
