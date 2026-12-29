import { useState } from 'react'
import { validateEnvironmentName } from '@agenthix/core'
import { addPlaceEnvironment, useAction } from 'wasp/client/operations'
import { Button, FormField, Input, Modal } from '@agenthix/ui/primitives'
import { ShowAttention } from '@agenthix/ui/attention'
import { tryAgain } from '../../shared/failureWords'
import type { SecretsPlace } from '../pages/secretsTypes'

/** Add an environment to a place. Its name is what workflows use, so it is chosen once. */
export function AddEnvironmentDialog({ place, taken, onClose, onAdded }: { place: SecretsPlace; taken: string[]; onClose: () => void; onAdded: (name: string) => void }) {
  const add = useAction(addPlaceEnvironment)
  const [name, setName] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const typed = name.trim()
  const same = taken.find(t => t.toLowerCase() === typed.toLowerCase())
  const problem = same ? `There is already an environment ${same}.` : validateEnvironmentName(typed).reason

  const submit = async () => {
    setTried(true)
    if (problem) return
    setBusy(true)
    setError(null)
    try {
      await add({ place, name: typed })
      onAdded(typed)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Add an environment">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }} data-testid="add-environment-dialog">
        <p className="text-small text-text-secondary">Each environment has its own secrets and variables, so the same name can have a different value in each.</p>
        <FormField label="Name" htmlFor="environment-name" hint="Workflows use this name, so it can't be changed later." error={tried ? problem : undefined}>
          <Input id="environment-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="Production" />
        </FormField>
        <ShowAttention kind="alert" text={error} title="The environment was not added" {...tryAgain(error, () => void submit())} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>Add</Button>
        </div>
      </form>
    </Modal>
  )
}
