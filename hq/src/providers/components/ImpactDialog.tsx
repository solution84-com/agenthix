import { useQuery, useAction, getAiProviderImpact, removeAiProvider, revokeAiProvider } from 'wasp/client/operations'
import type { AiProviderSummary } from '@agenthix/core'
import { AI_PROVIDER_VENDOR_INFO } from '@agenthix/core'
import { impactLines } from './providerWords'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { ConfirmAction } from '../../shared/components/ConfirmAction'

export type ImpactKind = 'remove' | 'revoke'

export interface ImpactDialogProps {
  kind: ImpactKind
  provider: AiProviderSummary
  /** Whether it says every admin is told; setup, where the person is the only admin, leaves it out. */
  adminNotice?: boolean
  onClose: () => void
}

/**
 * Remove or revoke, with what falls to what read from the operation before anything is confirmed. Neither is refused:
 * taking away the last provider of a type warns that it goes down until another is added (ADR-0160).
 */
export function ImpactDialog({ kind, provider, adminNotice = true, onClose }: ImpactDialogProps) {
  const query = useQuery(getAiProviderImpact, { id: provider.id })
  const { data: impact } = query
  const read = useBackgroundRead(query, { what: 'What depends on it' })
  const act = useAction(kind === 'remove' ? removeAiProvider : revokeAiProvider)
  const vendor = AI_PROVIDER_VENDOR_INFO[provider.vendor].label
  const revoke = kind === 'revoke'

  return (
    <ConfirmAction
      title={revoke ? `Revoke ${provider.name} now?` : `Remove ${provider.name}?`} confirmLabel={revoke ? 'Revoke now' : 'Remove'} destructive ready={!!impact}
      act={() => act({ id: provider.id })} failedTitle="The change was not made" fallback="Could not do that" onClose={onClose}
    >
      <div className="space-y-4">
        {revoke && <p className="text-body text-text-secondary">For a key that may have leaked. HQ drops it at once, and nothing can use it again.</p>}
        {!impact && !read.failedWithoutData && <p className="text-small text-text-muted">Checking what depends on it…</p>}
        {read.nudge}
        {impact && (
          <ul className="space-y-2 text-body text-text-secondary">
            {impactLines(impact).map(line => <li key={line}>{line}</li>)}
            {impactLines(impact).length === 0 && <li>Nothing uses it.</li>}
          </ul>
        )}
        {revoke && <p className="text-small text-text-muted">Revoke the key at {vendor} too: HQ cannot.</p>}
        {impact && adminNotice && <p className="text-small text-text-muted">Every organisation admin is told what moved, and it is recorded.</p>}
      </div>
    </ConfirmAction>
  )
}
