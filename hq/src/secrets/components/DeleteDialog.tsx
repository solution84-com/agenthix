import { deletePlaceSecret, deletePlaceVariable, useAction } from 'wasp/client/operations'
import type { SecretsPlace, UsingWorkflowView, ValueKind } from '../pages/secretsTypes'
import { ConfirmAction } from '../../shared/components/ConfirmAction'

const refusedForUse = (error: unknown) => (error as { data?: { code?: string } } | null)?.data?.code === 'in_use'

/**
 * Delete a secret or a variable. The server refuses while a workflow that is on names it, listing them; the refusal
 * then offers *Turn off what uses it*, as the question does when one is known to be on.
 */
export function DeleteDialog({ onClose, place, kind, name, usedBy, onTurnOff }: {
  onClose: () => void
  place: SecretsPlace
  kind: ValueKind
  name: string
  usedBy: UsingWorkflowView[]
  onTurnOff: () => void
}) {
  const removeSecret = useAction(deletePlaceSecret)
  const removeVariable = useAction(deletePlaceVariable)
  const on = usedBy.filter((w) => w.enabled)
  const turnOff = { label: 'Turn off what uses it', onClick: onTurnOff }

  return (
    <ConfirmAction
      title={`Delete ${name}?`} confirmLabel="Delete" destructive alternative={on.length > 0 ? turnOff : undefined}
      act={() => (kind === 'secret' ? removeSecret : removeVariable)({ place, name })}
      failedTitle="It was not deleted" failureActions={(e) => (refusedForUse(e) ? [turnOff] : [])} onClose={onClose}
    >
      <p className="text-small text-text-secondary" data-testid="delete-dialog">
        {kind === 'secret' ? 'Its value is destroyed; its record stays.' : 'Its value is removed; its changes stay in the history.'}
        {on.length > 0 && ` ${on.map((w) => w.name).join(', ')} ${on.length === 1 ? 'uses' : 'use'} it and ${on.length === 1 ? 'is' : 'are'} on.`}
      </p>
    </ConfirmAction>
  )
}
