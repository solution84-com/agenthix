import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'

/** Closed projects, folded away under *Closed · N* (spaces spec S18; screens N13, N22): kept, read-only, out of the way. */
export function ClosedFold({ count, children }: { count: number; children: ReactNode }) {
  return (
    <details className="group">
      <summary className={`flex w-fit cursor-pointer list-none items-center gap-1 rounded text-small text-text-secondary hover:text-text-primary ${FOCUS_RING}`}>
        <ChevronRight size={14} aria-hidden className="transition-transform group-open:rotate-90" />
        Closed · {count}
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}
