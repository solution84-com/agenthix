import type { ReactNode } from 'react'
import { FOCUS_RING, FOCUS_RING_INSET } from '@agenthix/ui/primitives'

/**
 * One list of Home or the Overview. Its heading can be gone to by `id`. `relative` holds the words only a screen reader
 * gets: out of it they would hang below the part that scrolls and make the frame around it scroll too.
 */
export function Section({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="relative min-w-0 rounded-xl border border-border bg-card">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-4 py-2">
        <h2 id={id} tabIndex={-1} className={`scroll-mt-4 rounded text-body font-medium text-text-primary ${FOCUS_RING}`}>{title}</h2>
        {note && <div className="text-small text-text-muted">{note}</div>}
      </div>
      {children}
    </section>
  )
}

export function GroupLine({ children }: { children: ReactNode }) {
  return <h3 className="border-t border-border-subtle bg-surface-1 px-4 py-1.5 text-small font-medium text-text-secondary">{children}</h3>
}

export function ShowMore({ count, what, onClick }: { count: number; what?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-11 w-full border-t border-border-subtle px-4 py-2 text-left text-small font-medium text-link hover:underline ${FOCUS_RING_INSET}`}>
      Show {count} more{what && <> <span className="sr-only">{what}</span></>}
    </button>
  )
}
