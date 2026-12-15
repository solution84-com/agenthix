import { useId, type ReactNode } from 'react'
import { CONTROL_HEIGHT } from '@agenthix/ui/primitives'
import { TASK_TYPE_NAME_MAX_LENGTH } from '@agenthix/core'
import { INPUT } from '../Part'

/** A type's name, as New task type and a type's page draw it. A type is a word: it has nothing else to choose (tasks.md T23). */
export function TypeNameField({ name, onName, disabled, hint }: {
  name: string
  onName: (name: string) => void
  disabled?: boolean
  hint?: ReactNode
}) {
  const id = useId()
  return (
    <div className="max-w-[420px]">
      <label htmlFor={id} className="mb-1.5 block text-small text-text-secondary">Name</label>
      <input
        id={id} value={name} disabled={disabled} maxLength={TASK_TYPE_NAME_MAX_LENGTH} onChange={e => onName(e.target.value)}
        className={`${INPUT} ${CONTROL_HEIGHT} py-0`}
      />
      {hint && <p className="mt-1.5 text-micro text-text-muted">{hint}</p>}
    </div>
  )
}
