import { useState } from 'react'
import { turnOffWhatUsesIt, useAction } from 'wasp/client/operations'
import { Button, Modal } from '@agenthix/ui/primitives'
import type { SecretsPlace, TurnedOffView, UsingWorkflowView, ValueKind } from '../pages/secretsTypes'
import { ConfirmAction } from '../../shared/components/ConfirmAction'

/**
 * Turn off what uses it (S7): lists the workflows that are on and says a run in progress is stopped, then, once done,
 * says what to do next. Revoking is one action.
 */
export function TurnOffDialog({ onClose, place, kind, name, usedBy }: {
  onClose: () => void
  place: SecretsPlace
  kind: ValueKind
  name: string
  usedBy: UsingWorkflowView[]
}) {
  const turnOff = useAction(turnOffWhatUsesIt)
  const on = usedBy.filter((w) => w.enabled)
  const [done, setDone] = useState<TurnedOffView | null>(null)

  if (done) {
    return (
      <Modal open onClose={onClose} title={`Turned off what uses ${name}`}>
        <div className="space-y-4" data-testid="turn-off-dialog">
          <p className="text-small text-text-secondary">
            {done.workflows.length === 0 ? 'No workflow that uses it was on.' : `Turned off: ${done.workflows.map((w) => w.name).join(', ')}.`}
            {done.runsStopped > 0 && ` ${done.runsStopped} ${done.runsStopped === 1 ? 'run' : 'runs'} in progress stopped.`}
          </p>
          <p className="text-small text-text-primary">{done.next}</p>
          <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </div>
      </Modal>
    )
  }
  return (
    <ConfirmAction
      title={`Turn off what uses ${name}?`} confirmLabel={on.length === 1 ? 'Turn off 1 workflow' : `Turn off ${on.length} workflows`} destructive ready={on.length > 0}
      act={() => turnOff({ place, kind, name })} failedTitle="The workflows were not turned off" onDone={setDone} onClose={onClose}
    >
      <div className="space-y-4" data-testid="turn-off-dialog">
        <p className="text-small text-text-secondary">For when it may have leaked. These workflows are turned off now, and a run in progress is stopped:</p>
        {on.length === 0
          ? <p className="rounded-lg border border-border bg-card px-3 py-2 text-small text-text-muted">No workflow that uses it is on.</p>
          : <ul className="space-y-1.5">{on.map((w) => <li key={w.id} className="rounded-lg border border-border bg-card px-3 py-2 text-small text-text-primary">{w.name}</li>)}</ul>}
      </div>
    </ConfirmAction>
  )
}
