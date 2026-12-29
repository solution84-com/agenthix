import { useState } from 'react'
import { Button, ConfirmDialog, type Refusal } from '@agenthix/ui/primitives'
import { api } from '../../api/client'
import { pressFailure, type PressFailure } from '../../api/pressFailure'
import { navigate } from '../../router'
import { sitePath } from '../../shell/menu'
import type { FleetHost, UnsavedComputer } from '../dashboard/types'
import { computerName, mayStillGo } from './RemoveMachineModal'

/** Why a machine stayed in its site, and the way to remove it all the same: a choice of its own, never the first one offered. */
export function UnsavedWork({ host, unsaved, first, refusal, onLeaving, onFailed }: {
  host: FleetHost
  unsaved: UnsavedComputer[]
  first: { fingerprint: string } | null
  refusal?: Refusal
  onLeaving: () => void
  /** Said by the page, since what it reads next may take this away. */
  onFailed: (failure: PressFailure) => void
}) {
  const [asks, setAsks] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = host.machineName
  const one = unsaved.length === 1
  const remove = () => {
    setBusy(true)
    api<{ left: boolean } | { leaving: object } | { stays: true }>(`/hosts/${host.fingerprint}/leave-site`, { method: 'POST', body: { membershipId: host.membershipId, loseComputers: unsaved.map(({ id, silent }) => ({ id, silent })) } })
      .then(answer => {
        if ('left' in answer) return navigate(first ? sitePath(first.fingerprint) : '/')
        onLeaving()
      })
      .catch((err: unknown) => {
        onFailed(pressFailure(`${name} was not removed`, err, remove, mayStillGo(name, 'If it does, the work you chose to lose is lost, unless it can be saved after all.')))
        onLeaving()
      })
      .finally(() => { setBusy(false); setAsks(false) })
  }
  return (
    <div className="mb-4 text-small text-text-primary">
      <ul className="mb-2 list-disc pl-5">
        {unsaved.map(c => <li key={c.id} className="break-words">{computerName(c)}: <span className="whitespace-pre-wrap text-text-secondary">{c.why}</span></li>)}
      </ul>
      <p className="mb-2">
        {unsaved.some(c => c.silent)
          ? `If ${name} was only cut off, the work can still be saved once it answers: remove it again then. If it was turned off or restarted, the work is lost already.`
          : 'Once the cause is put right, remove the machine again.'}
      </p>
      <Button variant="secondary" refusal={refusal} onClick={() => setAsks(true)}>Remove it anyway…</Button>
      <ConfirmDialog open={asks} title={`Remove ${name} and lose this work?`} confirmLabel={`Remove ${name} and lose the work`} destructive busy={busy} onConfirm={remove} onCancel={() => setAsks(false)}>
        <p>What {one ? 'this Computer has' : 'these Computers have'} not saved is lost, and nobody can bring it back:</p>
        <ul className="my-1 list-disc pl-5 text-small">{unsaved.map(c => <li key={c.id}>{computerName(c)}</li>)}</ul>
        <p>If it can be saved after all, it is. Any other Computer on {name} saves its work first. Every fleet admin sees this choice under Activity.</p>
      </ConfirmDialog>
    </div>
  )
}
