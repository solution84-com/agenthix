import { useState } from 'react'
import { useAction, reviewTaskWords } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import type { TaskReworded as Reworded } from '../taskWords'

/**
 * Someone who can't see the project's work changed what this task says, and no member has read it since (access.md
 * A10): no run of it starts by itself until one does. Review says it was read; Run, at the top of the Details, does the same.
 */
export function TaskReworded({ taskId, reworded, held, readOnly, change }: {
  taskId: string
  reworded: Reworded
  /** A start is waiting for it already. */
  held: boolean
  readOnly: boolean
  /** Runs the press, reads the task again, and says why when it fails. */
  change: (what: string, work: () => Promise<unknown>) => void
}) {
  const reviewFn = useAction(reviewTaskWords)
  const [busy, setBusy] = useState(false)
  const review = () => {
    setBusy(true)
    change('The task', () => reviewFn({ taskId, rewordedAt: reworded.at }).finally(() => setBusy(false)))
  }
  return (
    <section aria-label="Changed since it was read" className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-body text-text-primary">{held ? 'Waiting for you: ' : ''}{reworded.byName} changed what it says</p>
        <p className="text-small text-text-muted">
          Read its title, description, labels, parent and milestone. {held ? 'Its run goes on once you press Review or Run.' : 'It won’t start by itself until someone who works here has read them.'}
        </p>
      </div>
      {!readOnly && <Button variant="secondary" disabled={busy} onClick={review}>Review</Button>}
    </section>
  )
}
