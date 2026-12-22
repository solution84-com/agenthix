import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useQuery, getPlaceSecrets, getPlaceVariables } from 'wasp/client/operations'
import { Button, EmptyState, SegmentedControl } from '@agenthix/ui/primitives'
import { useWorkspaces } from '../../storage/pages/filesToolData'
import { AddSecretDialog } from '../components/AddSecretDialog'
import { ColumnHeads } from '../components/ColumnHeads'
import { SecretRow } from '../components/SecretRow'
import { VariableDialog } from '../components/VariableDialog'
import { VariableRow } from '../components/VariableRow'
import type { SecretsPlace } from './secretsTypes'
import { useSecretsUrl, type SecretsTab } from './useSecretsUrl'
import { useBackgroundRead } from '@agenthix/ui/attention'

export const SECRETS_REFRESH_MS = 30_000

const TAB_NOTE: Record<SecretsTab, string> = {
  secrets: 'Encrypted, and never shown again once saved. Agents see their names only; a workflow step gets one only if it names it.',
  variables: 'Plain values, shown to everyone here and to agents. A workflow that names one has it as an environment variable in every step. Never put a secret here.',
}

/**
 * The Vault: secrets and variables (secrets spec part 3; screens part 5, U6), two tabs with the same columns.
 * Everyone in the place reads; only its administrators see the controls that write. Each tab is its own read: one that
 * failed says so in its own tab, with no count, and the other is used as ever.
 */
export function SecretsTool({ place }: { place: SecretsPlace }) {
  const { tab, setTab } = useSecretsUrl()
  const secrets = useQuery(getPlaceSecrets, { place }, { refetchInterval: SECRETS_REFRESH_MS })
  const variables = useQuery(getPlaceVariables, { place }, { refetchInterval: SECRETS_REFRESH_MS })
  const secretsRead = useBackgroundRead(secrets, { what: 'Secrets', pollMs: SECRETS_REFRESH_MS })
  const variablesRead = useBackgroundRead(variables, { what: 'Variables', pollMs: SECRETS_REFRESH_MS })
  const { workspaces } = useWorkspaces({ ownerType: place.type, ownerId: place.id })
  const [adding, setAdding] = useState(false)
  const [addingSecretNamed, setAddingSecretNamed] = useState<string | null>(null)
  const activeRead = tab === 'secrets' ? secretsRead : variablesRead
  const mayChange = secrets.data?.mayChange ?? variables.data?.mayChange ?? false
  const withRepo = (workspaces ?? []).find((w) => w.repoUrl)
  const repository = withRepo?.repoUrl ? { workspaceId: withRepo.id, repoUrl: withRepo.repoUrl } : null

  const held = secrets.data?.secrets, values = variables.data?.variables
  const rows = tab === 'secrets' ? held : values
  const counted = (label: string, list: unknown[] | undefined) => (list ? `${label} · ${list.length}` : label)
  return (
    <div className="max-w-5xl space-y-4 p-4">
      {!activeRead.failedWithoutData && activeRead.nudge}
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <SegmentedControl kind="tabs" label="Vault" value={tab} onChange={setTab}
            options={[
              { value: 'secrets', label: counted('Secrets', held) },
              { value: 'variables', label: counted('Variables', values) },
            ]} />
        </div>
        {rows && mayChange && <Button onClick={() => setAdding(true)}>{tab === 'secrets' ? 'Add a secret' : 'Add a variable'}</Button>}
      </div>
      <p className="text-small text-text-secondary">{TAB_NOTE[tab]}</p>
      {rows && !mayChange && <p className="text-small text-text-muted">Only the administrators change these.</p>}
      {!rows ? (activeRead.nudge ?? <p className="py-2 text-small text-text-muted">Loading…</p>) : rows.length === 0 ? (
        <EmptyState icon={KeyRound} variant="inline" title={tab === 'secrets' ? 'No secrets yet' : 'No variables yet'}
          hint={tab === 'secrets' ? 'A secret is a key, password or token a workflow step may use. It is kept encrypted and never shown.' : 'A variable is a plain setting, such as a host name or an environment.'} />
      ) : (
        <div className="space-y-2">
          <ColumnHeads />
          <ul aria-label={tab === 'secrets' ? 'Secrets' : 'Variables'} className="space-y-2">
            {tab === 'secrets'
              ? held?.map((s) => <SecretRow key={s.name} place={place} secret={s} mayChange={mayChange} />)
              : values?.map((v) => <VariableRow key={v.name} place={place} variable={v} mayChange={mayChange} onMoveToSecrets={(name) => { setTab('secrets'); setAddingSecretNamed(name) }} />)}
          </ul>
        </div>
      )}
      {adding && tab === 'secrets' && <AddSecretDialog open onClose={() => setAdding(false)} place={place} repository={repository} />}
      {adding && tab === 'variables' && <VariableDialog open onClose={() => setAdding(false)} place={place} onMoveToSecrets={(name) => { setAdding(false); setTab('secrets'); setAddingSecretNamed(name) }} />}
      {addingSecretNamed !== null && <AddSecretDialog open onClose={() => setAddingSecretNamed(null)} place={place} repository={repository} initialName={addingSecretNamed} />}
    </div>
  )
}
