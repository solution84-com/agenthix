import { useState } from 'react'
import { useAction, readAsOwner } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import { keepFocus } from '../../shared/keepFocus'
import type { NewOwner } from '../queries'

/**
 * Somebody else made this person the task's owner (Home and Questions spec, O7): nothing runs with their access until they have read it.
 * They are told so, and say so; anyone else only once a start waits for it, since Run would start it as theirs.
 */
export function TaskNewOwner({ taskId, owner, held, readOnly, change }: {
  taskId: string
  owner: NewOwner
  /** A start is waiting already. */
  held: boolean
  readOnly: boolean
  /** Runs the press, reads the task again, and says why when it fails. */
  change: (what: string, work: () => Promise<unknown>) => void
}) {
  const read = useAction(readAsOwner)
  const [busy, setBusy] = useState(false)
  const review = () => {
    keepFocus()
    setBusy(true)
    change('The task', () => read({ taskId }).finally(() => setBusy(false)))
  }
  return (
    <section aria-label="New owner" className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-body text-text-primary wrap-anywhere">{owner.you ? 'You are this task’s owner now' : `Waiting for ${owner.name}, its new owner, to read it`}</p>
        <p className="text-small text-text-muted">
          {owner.you
            ? `A run that an agent starts has your access. ${held ? 'One is waiting, and goes on once you say so.' : 'None starts until you have read the task and said so.'}`
            : 'An agent started it, so it would run with their access. Press Run to start it with yours instead.'}
        </p>
      </div>
      {owner.you && !readOnly && <Button variant="secondary" disabled={busy} onClick={review}>I have read it</Button>}
    </section>
  )
}
