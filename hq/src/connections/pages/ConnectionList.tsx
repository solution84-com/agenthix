import { useRef } from 'react'
import { Link } from 'react-router'
import { BUTTON_SECONDARY, FOCUS_RING } from '@agenthix/ui/primitives'
import { CONNECTION_GROUP_INFO, type ConnectionView } from '../../shared/connections'
import { ConnectionActions } from './ConnectionActions'
import { connectionDate, connectionStatus, type ConnectionStatus } from './connectionStatus'

export function ConnectionList({ connections }: { connections: ConnectionView[] }) {
  if (connections.length === 0) {
    return <p className="text-body text-text-muted">You have no connections yet.</p>
  }
  const now = Date.now()
  return (
    <ul className="space-y-3">
      {connections.map(c => <ConnectionRow key={c.id} connection={c} status={connectionStatus(c, now)} />)}
    </ul>
  )
}

function ConnectionRow({ connection: c, status }: { connection: ConnectionView; status: ConnectionStatus }) {
  const name = useRef<HTMLParagraphElement>(null)
  return (
    <li className="bg-surface-1 border border-border rounded-xl p-4 space-y-2">
      <div className="flex items-start justify-between gap-4 max-sm:flex-col max-sm:gap-3">
        <div className="min-w-0 max-w-full">
          <p ref={name} tabIndex={-1} className={`text-body font-medium break-words outline-none ${status === 'revoked' ? 'text-text-secondary' : 'text-text-primary'}`}>
            {status === 'revoked' ? c.name : <Link to={`/settings/connections/${c.id}`} className={`rounded hover:underline ${FOCUS_RING}`}>{c.name}</Link>}
          </p>
          <p className="text-small font-mono text-text-muted">{c.tokenPrefix}…</p>
        </div>
        {status !== 'revoked' && (
          <div className="flex shrink-0 flex-wrap justify-end gap-2 max-sm:justify-start">
            <Link to={`/settings/connections/${c.id}`} className={`inline-flex items-center rounded-button px-2.5 py-1 text-micro font-button ${BUTTON_SECONDARY}`}>Change permissions</Link>
            <ConnectionActions connection={c} onRevoked={() => name.current?.focus()} />
          </div>
        )}
      </div>

      <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-small">
        <dt className="text-text-muted">Permissions</dt>
        <dd className="text-text-secondary">{c.groups.map(g => CONNECTION_GROUP_INFO[g].label).join(', ')}</dd>
        <dt className="text-text-muted">Projects</dt>
        <dd className="text-text-secondary">{c.projects === null ? 'All my projects' : c.projects.map(p => p.name).join(', ')}</dd>
        <dt className="text-text-muted">Last used</dt>
        <dd className="text-text-secondary">{c.lastUsedAt ? connectionDate(c.lastUsedAt) : 'Never'}</dd>
        <dt className="text-text-muted">{status === 'revoked' ? 'Revoked' : status === 'expired' ? 'Expired' : 'Expires'}</dt>
        <dd className={status === 'active' ? 'text-text-secondary' : 'text-warning'}>
          {connectionDate(status === 'revoked' && c.revokedAt ? c.revokedAt : c.expiresAt)}
        </dd>
      </dl>
    </li>
  )
}
