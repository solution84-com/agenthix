import { useEffect, useState, type FormEvent } from 'react'
import { SITE_NAME_RULE, parseSiteName } from '@agenthix/core'
import { Button, FormField, Input, Modal } from '@agenthix/ui/primitives'
import { Notice } from '../../components'
import { api, ApiError } from '../../api/client'
import { pressFailure, type PressFailure } from '../../api/pressFailure'
import type { FleetHost } from '../dashboard/types'

/** *Rename…*, on a site's page: the site's own name, here, in HQ and on its machine. The machines keep theirs. */
export function RenameModal({ host, open, onClose, onRenamed }: { host: FleetHost; open: boolean; onClose: () => void; onRenamed: () => void }) {
  const [name, setName] = useState(host.siteName)
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<string>()
  const [error, setError] = useState<PressFailure | null>(null)
  useEffect(() => { if (open) { setName(host.siteName); setWrong(undefined); setError(null) } }, [open])

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    const next = parseSiteName(name)
    if (!next) return setWrong(SITE_NAME_RULE)
    setWrong(undefined)
    setBusy(true)
    setError(null)
    api(`/hosts/${host.fingerprint}/site-name`, { method: 'PUT', body: { name: next } })
      .then(() => { onRenamed(); onClose() })
      .catch((err: unknown) => {
        const said = err instanceof Error ? err.message : String(err)
        if (err instanceof ApiError && (err.code === 'name_taken' || err.code === 'malformed')) setWrong(said)
        else setError(pressFailure('The site was not renamed', err, () => save(), {
          title: 'It is not known whether the site was renamed', text: 'Try again, so that HQ and the machine have the same name.',
        }))
      })
      .finally(() => setBusy(false))
  }
  return (
    <Modal open={open} onClose={onClose} title={`Rename ${host.siteName}`}>
      <form onSubmit={save} noValidate aria-label="Rename the site">
        <FormField label="The site's name" htmlFor="rename-site" error={wrong} hint="People see it in HQ as where work runs. The machine keeps its own name.">
          <Input id="rename-site" value={name} maxLength={64} autoComplete="off" spellCheck={false} disabled={busy} onChange={e => setName(e.target.value)} />
        </FormField>
        {error && <Notice kind="alert" title={error.title} retry={error.retry}>{error.text}</Notice>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>Save</Button>
        </div>
      </form>
    </Modal>
  )
}
