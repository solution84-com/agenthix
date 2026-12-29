import { useState } from 'react'
import { proveMyself, setEnvironmentForComputers, useAction } from 'wasp/client/operations'
import { Button, FormField, Input, Modal } from '@agenthix/ui/primitives'
import { ShowAttention } from '@agenthix/ui/attention'
import { tryAgain } from '../../shared/failureWords'
import { BRANDING } from '@agenthix/core'
import type { SecretsPlace } from '../pages/secretsTypes'

const refusedPassword = (e: unknown): string | null => {
  const { statusCode, message } = (e ?? {}) as { statusCode?: number; message?: string }
  return statusCode === 400 && message ? message : null
}

/**
 * Letting Computers use an environment: what it opens to whom, and the admin's own password, since a session left open
 * must not be enough. The password proves who they are first; only then is the switch asked for.
 */
export function LetComputersDialog({ place, name, onClose }: { place: SecretsPlace; name: string; onClose: () => void }) {
  const prove = useAction(proveMyself)
  const set = useAction(setEnvironmentForComputers)
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const submit = async () => {
    if (!password) return setWrong('Enter your password.')
    setBusy(true)
    setWrong(null)
    setError(null)
    try {
      const proved = await prove({ password }).catch((e: unknown) => {
        const why = refusedPassword(e)
        if (!why) throw e
        setWrong(why)
        return null
      })
      if (!proved) return
      await set({ place, name, on: true, proof: proved.proof })
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Let Computers use ${name}?`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }} data-testid="let-computers-dialog">
        <ul className="list-disc space-y-1 pl-5 text-small text-text-secondary">
          <li>Agents, and code they write or install, can read every secret and variable in it, ones added later included.</li>
          <li>So can everyone who works in the project, though the Vault shows a secret to no one.</li>
          <li>What agents read can reach their model provider.</li>
          <li>It holds for Computers started from now on. Turning it off later doesn't take back what a Computer or an agent has already read; only replacing the secrets does.</li>
        </ul>
        <FormField label="Your password" htmlFor="prove-password" error={wrong ?? undefined}>
          <Input id="prove-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </FormField>
        <details className="text-small text-text-muted">
          <summary className="cursor-pointer py-3 sm:py-0">Forgot it?</summary>
          <p className="mt-1">
            An organisation admin can make you a reset link in Manage organisation › People and invitations. If you are the only one, whoever runs
            HQ's machine can, with <code className="font-mono text-text-secondary">{BRANDING.cliCommand} hq reset-password &lt;username&gt;</code>.
            Setting a new password signs you out everywhere.
          </p>
        </details>
        <ShowAttention kind="alert" text={error} title={`Computers can't use ${name} yet`} {...tryAgain(error, () => void submit())} onClose={() => setError(null)} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>Let Computers use it</Button>
        </div>
      </form>
    </Modal>
  )
}
