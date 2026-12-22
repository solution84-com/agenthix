import { useAction, useQuery, getAssetHolders, removeLibraryAsset } from 'wasp/client/operations'
import { ConfirmAction } from '../../../../shared/components/ConfirmAction'
import { useBackgroundRead } from '@agenthix/ui/attention'

/**
 * *Remove*: names what it reaches and asks first (D17; board U3). A skill's agents stop using it; what was made from a
 * template is left as it is. Its history is kept.
 */
export function RemoveDialog({ assetId, title, template = false, onClose, onRemoved }: { assetId: string; title: string; template?: boolean; onClose: () => void; onRemoved: () => void }) {
  const query = useQuery(getAssetHolders, { assetId })
  const { data: holders } = query
  const read = useBackgroundRead(query, { what: 'Who holds it' })
  const remove = useAction(removeLibraryAsset)
  const names = holders?.agents.map(a => a.name) ?? []
  const made = holders?.made ?? []
  const who = holders?.everyAgent ? 'Every agent has it.' : names.length === 0 ? 'No agent has it.' : `${names.join(' and ')} ${names.length === 1 ? 'has' : 'have'} it.`
  const consequence = names.length === 0 ? '' : " They'll stop using it on their next turn. Their pages will show it as missing, with Install."
  // A template: nothing has it, but things were made from it, and removing it never changes them (adr-0072).
  const reach = template
    ? made.length === 0 ? 'Nothing has been made from it.' : `${made.map(m => m.name).join(' and ')} ${made.length === 1 ? 'was' : 'were'} made from it. ${made.length === 1 ? 'It stays' : 'They stay'} as ${made.length === 1 ? 'it is' : 'they are'}.`
    : `${who}${consequence}`
  return (
    <ConfirmAction
      title={`Remove ${title}?`} confirmLabel="Remove" destructive ready={!!holders}
      act={() => remove({ assetId, confirmed: true })} failedTitle="The asset was not removed" fallback="That did not work. Nothing was changed." onDone={onRemoved} onClose={onClose}
    >
      <div className="space-y-3 text-body text-text-secondary">
        {read.failedWithoutData ? read.nudge : !holders ? <p>Loading…</p> : (
          <>
            <p data-testid="remove-reach">{reach}</p>
            <p>{template ? 'Its history is kept, so an administrator can put it back.' : 'Its history is kept, so it can be installed again with its versions and credit.'}</p>
          </>
        )}
      </div>
    </ConfirmAction>
  )
}
