import { AutomationSwitch } from '@agenthix/ui/projects'

/** A routine's on/off, with its state in words beside it; for someone who may not change it, the words alone (tasks.md T5b). */
export function RoutineSwitch({ title, on, why, busy, onChange }: {
  title: string
  on: boolean
  why?: string
  busy?: boolean
  onChange: (on: boolean) => void
}) {
  if (why) return <span className="inline-flex h-9 shrink-0 items-center px-1 text-small text-text-secondary max-sm:h-11">{on ? 'On' : 'Off'}</span>
  return (
    <span className="inline-flex h-9 shrink-0 items-center gap-2 px-1 text-small text-text-secondary max-sm:h-11">
      <AutomationSwitch label={`${title}: ${on ? 'on' : 'off'}`} on={on} disabled={busy} onChange={onChange} />
      <span aria-hidden>{on ? 'On' : 'Off'}</span>
    </span>
  )
}
