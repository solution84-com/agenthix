import { CARD_CHOSEN, CARD_CLICKABLE } from '@agenthix/ui/primitives'
import { ACCESS_ORDER, accessWords, type AccessLevel } from './accessWords'

/**
 * *Who can find it*: the three choices as cards, each saying what it means (spaces spec S14), in New project and in a
 * project's Settings alike. `legendHidden` where a label above already says *Who can find it*.
 */
export function AccessChoices({ name, value, spaceName, onChange, disabled = false, legendHidden = false }: {
  name: string
  value: AccessLevel
  spaceName?: string | null
  onChange: (level: AccessLevel) => void
  disabled?: boolean
  legendHidden?: boolean
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className={legendHidden ? 'sr-only' : 'mb-1.5 text-small font-medium text-text-secondary'}>Who can find it</legend>
      <div className="space-y-2">
        {ACCESS_ORDER.map(level => {
          const words = accessWords(level, spaceName)
          return (
            <label key={level} className={`flex cursor-pointer gap-3 rounded-xl border bg-card p-3 ${CARD_CLICKABLE} ${value === level ? CARD_CHOSEN : ''}`}>
              <input type="radio" name={name} value={level} checked={value === level} onChange={() => onChange(level)} className="mt-1 accent-accent" />
              <span>
                <span className="block text-body font-medium text-text-primary">{words.name}</span>
                <span className="block text-small text-text-muted">{words.says}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
