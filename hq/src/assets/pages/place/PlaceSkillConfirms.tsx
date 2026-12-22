import { ConfirmAction } from '../../../shared/components/ConfirmAction'
import type { SkillGroup } from './placeSkillsModel'

const FAILED = { failedTitle: 'The skill was not changed', fallback: "That didn't work. Nothing was changed." }

/** *All on* and *All off* name what they would switch before they do it. */
export function ConfirmSwitchAll({ on, group, names, act, onClose }: {
  on: boolean
  group?: SkillGroup
  names: string[]
  act: () => Promise<unknown>
  onClose: () => void
}) {
  const scope = group ? 'in this group' : 'on this page'
  return (
    <ConfirmAction
      title={on ? 'Switch these skills on?' : 'Switch these skills off?'} confirmLabel={on ? 'All on' : 'All off'} ready={names.length > 0}
      act={act} {...FAILED} failedTitle="The skills were not changed" onClose={onClose}
    >
      <div className="space-y-3" data-testid="confirm-switch-all">
        {names.length === 0 ? (
          <p className="text-small text-text-secondary">Nothing {scope} would change. Nothing was changed.</p>
        ) : (
          <>
            <p className="text-small text-text-secondary">
              {on ? 'Agents will follow the files of' : 'Agents will stop using'} {names.length === 1 ? 'this skill' : `these ${names.length} skills`}, as they are now:
            </p>
            <ul className="max-h-48 list-disc overflow-auto pl-5 text-body text-text-primary">{names.map((n) => <li key={n}>{n}</li>)}</ul>
            {on && <p className="text-small text-text-muted">Only a skill whose files are still the ones shown is switched; any other is left as it was.</p>}
          </>
        )}
      </div>
    </ConfirmAction>
  )
}

export function ConfirmRemove({ name, note, act, onClose }: { name: string; note: string; act: () => Promise<unknown>; onClose: () => void }) {
  return (
    <ConfirmAction title={`Remove ${name}?`} confirmLabel="Remove" destructive act={act} {...FAILED} onClose={onClose}>
      <p className="text-small text-text-secondary" data-testid="confirm-remove-skill">{note}</p>
    </ConfirmAction>
  )
}
