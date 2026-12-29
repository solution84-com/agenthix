import { useState } from 'react'
import { Button, useAttention } from '@agenthix/ui/primitives'
import { api } from '../../api/client'
import { runCommand } from '../../api/command'
import { pressFailure } from '../../api/pressFailure'
import { useShellPanel } from '../../shell/useShellPanel'
import type { FleetHost } from '../dashboard/types'
import { HQ_KEY } from '../maintenance/things'
import { lockOf, lockWords } from './locked'

/** What is locked on a machine for an upgrade or a restore; once that can't end by itself, the two ways out. */
export function LockedSection({ host, now, onChanged, pollMs }: { host: FleetHost; now: Date; onChanged: () => void; pollMs?: number }) {
  const [busy, setBusy] = useState(false)
  const attention = useAttention()
  const { openMaintenance } = useShellPanel()
  const lock = lockOf(host)
  if (!lock) return attention.dialog
  const words = lockWords(lock, now)
  const tryNow = async () => {
    setBusy(true)
    const outcome = await runCommand(host.fingerprint, { op: 'unlock', target: lock.target }, pollMs)
    if (outcome && !outcome.ok) attention.show(pressFailure(`${lock.target === 'hq' ? 'HQ and its site are' : 'The site is'} still locked`, new Error(outcome.message), () => void tryNow()))
    // The figures shown are from before it was tried.
    await api(`/hosts/${host.fingerprint}/figures`).catch(() => {})
    setBusy(false)
    onChanged()
  }
  return (
    <section aria-label="Locked" className="mb-4 rounded-2xl border border-border px-4 py-3.5 text-body text-text-primary">
      <p className="break-words"><b className="font-semibold">{words.since}</b> {words.why}</p>
      <p className="mt-1 text-small text-text-secondary">{words.next}</p>
      {lock.stuck && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void tryNow()}>{busy ? 'Trying…' : 'Try now'}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => openMaintenance(host.hqMachine ? HQ_KEY : host.fingerprint, 'restore')}>Use another backup…</Button>
        </div>
      )}
      {attention.dialog}
    </section>
  )
}
