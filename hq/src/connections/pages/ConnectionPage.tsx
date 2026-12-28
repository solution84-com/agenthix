import { useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { changeConnectionPermissions, getMyConnections, useQuery } from 'wasp/client/operations'
import { ReadFailure, ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { changeGroup, type ConnectionGroup, type ConnectionView } from '../../shared/connections'
import { pressFailureWords, tryAgain } from '../../shared/failureWords'
import { SettingsSubpage } from '../../settings/pages/SettingsSubpage'
import { ConnectionActions } from './ConnectionActions'
import { connectionDate, connectionStatus } from './connectionStatus'
import { PermissionChoices } from './PermissionChoices'

const UNDER = { label: 'Connections', href: '/settings/connections' }

/** One of the person's own connections, and what it may do. */
export function ConnectionPage() {
  const { connectionId } = useParams<{ connectionId: string }>()
  const query = useQuery(getMyConnections)
  const read = useBackgroundRead(query, { what: 'This connection' })
  const connection = query.data?.connections.find(c => c.id === connectionId)
  const status = connection && connectionStatus(connection, Date.now())
  const heading = useRef<HTMLHeadingElement>(null)
  // Held here, not in the form: a connection revoked meanwhile takes the form away, and why the save failed is still said.
  const [failed, setFailed] = useState<{ words: string; retry?: () => void } | null>(null)
  return (
    <SettingsSubpage title={connection?.name ?? 'Connection'} under={UNDER}>
      <div className="space-y-6">
        {connection && (
          <div className="flex items-start justify-between gap-4 max-sm:flex-col max-sm:gap-3">
            <div className="min-w-0 max-w-full">
              <h1 ref={heading} tabIndex={-1} className="break-words text-h1 font-medium text-text-primary outline-none">{connection.name}</h1>
              {status !== 'revoked' && <p className="mt-0.5 text-small text-text-secondary">What this connection may do. It can never do more than you can.</p>}
            </div>
            {status !== 'revoked' && <div className="flex shrink-0 flex-wrap gap-2"><ConnectionActions connection={connection} onRevoked={() => heading.current?.focus()} /></div>}
          </div>
        )}
        {read.nudge}
        {query.isLoading && <p className="text-body text-text-muted">Loading…</p>}
        {query.data && !connection && <ReadFailure what="This connection" final="You have no connection at this address" />}
        <div role="status">
          {connection && status === 'active' && <p className="text-small text-text-secondary">Expires on {connectionDate(connection.expiresAt)}.</p>}
          {connection && status === 'revoked' && <p className="text-body text-text-secondary">This connection was revoked, so it can’t be used or changed.</p>}
          {connection && status === 'expired' && (
            <p className="text-body text-text-secondary">This connection expired on {connectionDate(connection.expiresAt)}, so it can’t be used. Renew it to use it again.</p>
          )}
        </div>
        {query.data && (!connection || status === 'revoked') && (
          <p className="text-body"><Link to={UNDER.href} className={`rounded text-link hover:underline ${FOCUS_RING}`}>See your connections, or make a new one</Link></p>
        )}
        {connection && status !== 'revoked' && <Permissions key={connection.id} connection={connection} expired={status === 'expired'} onFailed={setFailed} />}
      </div>
      <ShowAttention kind="alert" text={failed?.words} title="The permissions were not changed" retry={failed?.retry}
        onClose={() => { setFailed(null); if (status === 'revoked') heading.current?.focus() }} />
    </SettingsSubpage>
  )
}

function Permissions({ connection, expired, onFailed }: {
  connection: ConnectionView; expired: boolean; onFailed: (failed: { words: string; retry?: () => void } | null) => void
}) {
  // What the person has changed and not saved; null, the boxes show what is saved.
  const [draft, setDraft] = useState<Set<ConnectionGroup> | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const result = useRef<HTMLParagraphElement>(null)
  const held = new Set(connection.groups)
  const chosen = draft ?? held
  const changed = chosen.size !== held.size || [...chosen].some(g => !held.has(g))

  async function save() {
    if (busy) return
    setBusy(true)
    onFailed(null)
    try {
      await changeConnectionPermissions({ id: connection.id, groups: [...chosen] })
      setDraft(null)
      setSaved(true)
      // Save has nothing left to do and goes off, which would drop the keyboard's place on the page.
      result.current?.focus()
    } catch (err) {
      onFailed({ words: pressFailureWords(err, 'Could not save the permissions'), ...tryAgain(err, () => void save()) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void save() }} aria-labelledby="connection-permissions" className="space-y-5 rounded-xl border border-border bg-surface-1 p-6">
      <h2 id="connection-permissions" className="text-body font-medium text-text-primary">Permissions</h2>
      <fieldset disabled={busy} aria-labelledby="connection-permissions">
        <PermissionChoices value={chosen} onChange={(g) => { setDraft(changeGroup(chosen, g)); setSaved(false) }} />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        {/* Not turned off while it saves: the keyboard stays on it, and a message closed afterwards gives it back. */}
        <Button type="submit" aria-busy={busy} disabled={!changed || chosen.size === 0}>{busy ? 'Saving…' : 'Save'}</Button>
        <p ref={result} role="status" tabIndex={-1} className="text-small text-text-secondary outline-none">
          {chosen.size === 0 ? 'Leave at least one on. To stop it altogether, revoke it.'
            : !saved || changed ? ''
              : expired ? 'Saved. It applies once you renew the connection.' : 'Saved. It applies from the next call.'}
        </p>
      </div>
    </form>
  )
}
