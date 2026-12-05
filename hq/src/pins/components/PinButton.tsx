import { Pin, PinOff } from 'lucide-react'
import { Tooltip, FOCUS_RING, DISABLED } from '@agenthix/ui/primitives'
import type { PinKindName } from '../pinTypes'
import { usePinToggle } from './usePinToggle'

type PinButtonProps = {
  kind: PinKindName
  itemId: string
  className?: string
  /** What pinning does, as the tooltip says it; its plain name (Pin, Unpin) otherwise. */
  says?: { pin: string; unpin: string }
  /** A pinned one shows the crossed-out pin, what pressing it does, instead of the filled pin (the space switcher's rows). */
  unpinIcon?: boolean
}

/** Pins or unpins one project, board, agent or space in the person's navigation. A pinned one shows the pin filled. */
export function PinButton({ kind, itemId, className = '', says, unpinIcon = false }: PinButtonProps) {
  const { ready, pinned, busy, toggle, dialog } = usePinToggle(kind, itemId)
  const label = pinned ? (says?.unpin ?? 'Unpin') : (says?.pin ?? 'Pin')

  return (
    <>
    {dialog}
    <Tooltip label={label} side="bottom">
      <button
        type="button"
        // Busy is said with aria-disabled, never disabled: a focused button that turns disabled drops focus to the
        // page, and the failure dialog would then return focus there instead of to the pin.
        onClick={() => { if (!busy) void toggle() }}
        disabled={!ready}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        aria-pressed={pinned}
        aria-label={label}
        className={`p-1.5 rounded-lg transition-colors ${FOCUS_RING} ${DISABLED} not-disabled:hover:bg-surface-hover not-disabled:active:bg-surface-pressed ${
          pinned ? 'text-text-primary' : 'text-text-muted not-disabled:hover:text-text-primary'
        } ${className}`}
      >
        {pinned && unpinIcon
          ? <PinOff className="w-4 h-4" aria-hidden />
          : <Pin className="w-4 h-4" fill={pinned ? 'currentColor' : 'none'} aria-hidden />}
      </button>
    </Tooltip>
    </>
  )
}
