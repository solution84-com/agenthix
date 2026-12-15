import { useState, type ReactNode } from 'react'
import { TimelineBand, useTimeline } from '@agenthix/ui/timeline'
import type { AddTo } from '../task/addTo'
import { QuickAdd } from '../task/QuickAdd'
import { AddButton } from '../roadmap/RoadmapSections'

/**
 * Adding inside a row (roadmap.md RD19d): its +, and the box every other part of the plan has, under it. `to`: none where
 * the person adds nothing. What someone is adding stays though they no longer could: hq says why when they press.
 */
export function useAddHere({ name, depth, to, onOpen, onMade, quiet = false }: {
  name: string
  /** Where the box stands. */
  depth: number
  to?: AddTo
  /** The row opens for what is added to be in sight. */
  onOpen: () => void
  onMade: (id: string) => void
  /** Beside a chart, shown over the end of the name when the row is pointed at or reached by the keyboard. To who taps, and on a phone, always there with room of its own. */
  quiet?: boolean
}): { button: ReactNode; box: ReactNode } {
  const [adding, setAdding] = useState(false)
  const [holding, setHolding] = useState<AddTo | null>(null)
  const { view } = useTimeline()
  const hides = quiet && view
  const at = adding ? to ?? holding : holding
  return {
    button: to && (
      <span className={`flex shrink-0 ${hides ? `rounded-md bg-surface-1 pointer-fine:absolute pointer-fine:right-1 ${adding ? '' : 'pointer-fine:opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100'}` : 'ml-auto'}`}>
        <AddButton name={name} pressed={adding} onPress={() => { setAdding(!adding); onOpen() }} />
      </span>
    ),
    box: at && (
      <TimelineBand depth={depth}>
        <div className="max-w-xl py-1.5">
          <QuickAdd to={at} inUseAtFirst onHolds={holds => setHolding(holds ? at : null)} onMade={(id) => { if (id) onMade(id) }} onLeave={() => setAdding(false)} />
        </div>
      </TimelineBand>
    ),
  }
}
