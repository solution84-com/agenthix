import type { MouseEvent, ReactNode } from 'react'
import type { BackgroundRead } from '@agenthix/ui/attention'
import { keepFocus } from './keepFocus'

const pressed = (e: MouseEvent) => (e.target as Element).closest('button') !== null

/** A read's nudge whose Try again goes once it is pressed: the keyboard's place is kept. */
export function TryAgainKept({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className} onClickCapture={e => { if (pressed(e)) keepFocus() }}>{children}</div>
}

/** One "Not up to date" for a page, however many of its reads failed. Its Try again reads all of those again. */
export function StaleLine({ reads, className }: { reads: readonly BackgroundRead[]; className?: string }) {
  const [said, ...others] = reads.filter(r => r.stale && r.nudge)
  if (!said) return null
  const press = (e: MouseEvent) => {
    if (!pressed(e)) return
    keepFocus()
    for (const r of others) r.retry()
  }
  return <div className={className} onClickCapture={press}>{said.nudge}</div>
}
