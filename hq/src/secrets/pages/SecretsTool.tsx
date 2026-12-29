import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { DEFAULT_ENVIRONMENT } from '@agenthix/core'
import { useQuery, getPlaceEnvironments, getPlaceSecrets, getPlaceVariables } from 'wasp/client/operations'
import { Button, EmptyState, SegmentedControl } from '@agenthix/ui/primitives'
import { useWorkspaces } from '../../storage/pages/filesToolData'
import { AddSecretDialog } from '../components/AddSecretDialog'
import { ColumnHeads } from '../components/ColumnHeads'
import { EnvironmentBar } from '../components/EnvironmentBar'
import { ForComputersRow } from '../components/ForComputersRow'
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

/** Once Computers may use it, and for as long as one still has it, agents read more than the names. */
const TAB_NOTE_FOR_COMPUTERS = "Encrypted, and never shown here once saved. Agents on this project's Computers can read them. A workflow step gets one only if it names it."

/**
 * The Vault: secrets and variables (secrets spec part 3; screens part 5, U6), two tabs with the same columns, of the
 * environment chosen above them. Someone who administers nothing here sees the choice only where there is one.
 * Everyone in the place reads; only its administrators see the controls that write. Each tab is its own read: one that
 * failed says so in its own tab, with no count, and the other is used as ever. Nothing is shown before it is known
 * which environment it is of, so nothing is ever added to another than the one that is named.
 */
export function SecretsTool({ place: whole }: { place: SecretsPlace }) {
  const { tab, setTab, environment: asked, setEnvironment } = useSecretsUrl()
  const environments = useQuery(getPlaceEnvironments, { place: whole }, { refetchInterval: SECRETS_REFRESH_MS })
  const environmentsRead = useBackgroundRead(environments, { what: 'The environments', pollMs: SECRETS_REFRESH_MS })
  const all = environments.data?.environments
  // One that an old link names and that is gone shows Default.
  const shown = all?.find(e => e.name === asked) ?? all?.[0]
  const environment = shown?.name ?? asked
  const place: SecretsPlace = environment === DEFAULT_ENVIRONMENT ? whole : { ...whole, environment }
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
  // Only Default's secrets can be set on GitHub from here.
  const repository = withRepo?.repoUrl && environment === DEFAULT_ENVIRONMENT ? { workspaceId: withRepo.id, repoUrl: withRepo.repoUrl } : null

  if (!all || !shown) return <div className="max-w-5xl p-4">{environmentsRead.nudge ?? <p className="py-2 text-small text-text-muted">Loading…</p>}</div>
  const { mayChange: mayChangeEnvironments, computersOn } = environments.data!
  const held = secrets.data?.secrets, values = variables.data?.variables
  const rows = tab === 'secrets' ? held : values
  const counted = (label: string, list: unknown[] | undefined) => (list ? `${label} · ${list.length}` : label)
  return (
    <div className="max-w-5xl space-y-4 p-4">
      {environmentsRead.nudge}
      {(mayChangeEnvironments || all.length > 1) && (
        <EnvironmentBar place={whole} environments={all} shown={shown} onShow={setEnvironment} mayChange={mayChangeEnvironments} />
      )}
      {whole.type === 'project' && (computersOn || shown.forComputers) && <ForComputersRow key={shown.name} place={whole} environment={shown} computersOn={computersOn} mayChange={mayChangeEnvironments} />}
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
      <p className="text-small text-text-secondary">{tab === 'secrets' && ((shown.forComputers && computersOn) || shown.held > 0) ? TAB_NOTE_FOR_COMPUTERS : TAB_NOTE[tab]}</p>
      {rows && !mayChange && <p className="text-small text-text-muted">Only the administrators change these.</p>}
      {!rows ? (activeRead.nudge ?? <p className="py-2 text-small text-text-muted">Loading…</p>) : rows.length === 0 ? (
        <EmptyState icon={KeyRound} variant="inline" title={tab === 'secrets' ? 'No secrets yet' : 'No variables yet'}
          hint={tab === 'secrets' ? 'A secret is a key, password or token a workflow step may use. It is kept encrypted, and the Vault never shows it.' : 'A variable is a plain setting, such as a host name or an environment.'} />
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
