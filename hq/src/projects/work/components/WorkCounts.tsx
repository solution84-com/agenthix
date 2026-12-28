import type { ReactNode } from 'react'
import { CARD_CLICKABLE } from '@agenthix/ui/primitives'
import type { CountCard } from './workWords'

const CARD = 'min-w-0 rounded-xl border bg-card px-3 py-2 text-left'

/**
 * The counts at the top of Home and of a project's Overview (H1 to H3). Pressing one goes to its list; one with nothing
 * in its list fades and is not a button. `last`: what stands in the last one's place, a running sprint.
 */
export function WorkCounts({ cards, onGo, last }: { cards: readonly CountCard[]; onGo: (key: CountCard['key']) => void; last?: ReactNode }) {
  return (
    <div role="group" aria-label="At a glance" data-testid="work-counts" className="grid grid-cols-2 gap-2 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {cards.map(c => {
        const empty = !c.count
        const body = (
          <>
            <span className="block truncate text-small text-text-secondary">{c.label}</span>
            <span className={`block text-h2 font-medium leading-tight tabular-nums ${empty ? 'text-text-muted' : 'text-text-primary'}`}>{c.count ?? '–'}</span>
            <span className="block text-small text-text-muted">{c.detail}</span>
          </>
        )
        return empty
          ? <div key={c.key} className={`${CARD} border-border-subtle`}>{body}</div>
          : <button key={c.key} type="button" onClick={() => onGo(c.key)} className={`${CARD} ${CARD_CLICKABLE}`}>{body}</button>
      })}
      {last}
    </div>
  )
}

/** Goes to a list on the page: its heading takes the focus, so that a keyboard and a screen reader go there too. */
export function goTo(id: string): void {
  const at = document.getElementById(id)
  if (!at) return
  at.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  at.focus({ preventScroll: true })
}
