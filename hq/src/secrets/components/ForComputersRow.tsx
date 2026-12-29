import { useState } from 'react'
import { setEnvironmentForComputers, useAction } from 'wasp/client/operations'
import { Switch } from '@agenthix/ui/primitives'
import { ShowAttention } from '@agenthix/ui/attention'
import { tryAgain } from '../../shared/failureWords'
import type { EnvironmentView, SecretsPlace } from '../pages/secretsTypes'
import { forComputersWords } from '../pages/secretsWords'
import { LetComputersDialog } from './LetComputersDialog'

const LABEL = 'Computers may use this environment'

/** Whether a project's Computers may have an environment. Turning it on asks for the admin's password; turning it off asks nothing. */
export function ForComputersRow({ place, environment, computersOn, mayChange }: { place: SecretsPlace; environment: EnvironmentView; computersOn: boolean; mayChange: boolean }) {
  const set = useAction(setEnvironmentForComputers)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const on = environment.forComputers

  const turnOff = async () => {
    setBusy(true)
    setError(null)
    try {
      await set({ place, name: environment.name, on: false })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-card px-3 py-2.5" data-testid="for-computers">
      <span className="pt-0.5">
        <Switch on={!!on} label={LABEL} disabled={busy} onChange={(next) => (next ? setAsking(true) : void turnOff())}
          refusal={mayChange ? undefined : { title: "You can't change this", reason: "Only this project's administrators choose what Computers may use." }} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-text-primary">{LABEL}</p>
        <p className="text-small text-text-secondary">
          {forComputersWords(environment, computersOn)}
        </p>
      </div>
      <ShowAttention kind="alert" text={error} title={`Computers may still use ${environment.name}`} {...tryAgain(error, () => void turnOff())} onClose={() => setError(null)} />
      {asking && <LetComputersDialog place={place} name={environment.name} onClose={() => setAsking(false)} />}
    </div>
  )
}
