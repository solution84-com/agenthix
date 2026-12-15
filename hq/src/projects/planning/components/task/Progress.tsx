import type { ReactNode } from 'react'
import { ProgressBar } from '../marks'

/**
 * How far everything beneath a task is (tasks.md T6), or everything in a milestone (roadmap.md RD10), at every level: one
 * number for everyone who sees it. `outOfSight`: how much of it this person can't see, which opens who added it.
 */
export function Progress({ of, count, outOfSight }: { of: 'subtask' | 'task'; count: { done: number; total: number }; outOfSight?: ReactNode }) {
  if (count.total === 0) return null
  return (
    <section aria-label="Progress" className="rounded-xl border border-border bg-card px-4 pb-4 pt-3">
      <p className="mb-2 flex flex-wrap items-baseline gap-x-4">
        <span className="text-body font-medium text-text-primary">{count.done} of {count.total} {count.total === 1 ? of : `${of}s`} done</span>
        {outOfSight && <span className="ml-auto">{outOfSight}</span>}
      </p>
      <ProgressBar done={count.done} total={count.total} thick />
    </section>
  )
}
