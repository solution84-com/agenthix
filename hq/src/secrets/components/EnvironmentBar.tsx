import { useState } from 'react'
import { DEFAULT_ENVIRONMENT } from '@agenthix/core'
import { deletePlaceEnvironment, useAction } from 'wasp/client/operations'
import { Button, NativeSelect } from '@agenthix/ui/primitives'
import { ConfirmAction } from '../../shared/components/ConfirmAction'
import type { EnvironmentView, SecretsPlace } from '../pages/secretsTypes'
import { AddEnvironmentDialog } from './AddEnvironmentDialog'

/** Which of a place's environments the Vault shows; its administrators add one, and delete one that is empty. */
export function EnvironmentBar({ place, environments, shown, onShow, mayChange }: {
  place: SecretsPlace; environments: EnvironmentView[]; shown: EnvironmentView; onShow: (name: string) => void; mayChange: boolean
}) {
  const remove = useAction(deletePlaceEnvironment)
  const [open, setOpen] = useState<'add' | 'delete' | null>(null)
  const { name } = shown
  const empty = name !== DEFAULT_ENVIRONMENT && shown.secrets + shown.variables === 0
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="environment-bar">
      <label htmlFor="vault-environment" className="text-small font-medium text-text-secondary">Environment</label>
      <NativeSelect id="vault-environment" value={name} onChange={(e) => onShow(e.target.value)} className="w-full sm:w-auto sm:max-w-full">
        {environments.map(e => <option key={e.name} value={e.name}>{e.forComputers ? `${e.name} · Computers may use it` : e.name}</option>)}
      </NativeSelect>
      {mayChange && (
        <span className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          {empty && <Button variant="secondary" aria-label={`Delete ${name}`} onClick={() => setOpen('delete')}>Delete</Button>}
          <Button variant="secondary" className="flex-1 justify-center sm:flex-none" onClick={() => setOpen('add')}>Add an environment</Button>
        </span>
      )}
      {open === 'add' && <AddEnvironmentDialog place={place} taken={environments.map(e => e.name)} onClose={() => setOpen(null)} onAdded={(added) => { setOpen(null); onShow(added) }} />}
      {open === 'delete' && (
        <ConfirmAction title={`Delete ${name}?`} confirmLabel="Delete" destructive failedTitle="It was not deleted" onClose={() => setOpen(null)}
          act={async () => { await remove({ place, name }); onShow(DEFAULT_ENVIRONMENT) }}>
          <p className="text-small text-text-secondary">It holds nothing. You can add it again later.</p>
        </ConfirmAction>
      )}
    </div>
  )
}
