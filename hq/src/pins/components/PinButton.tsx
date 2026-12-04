import { useState } from 'react'
import { Pin, PinOff } from 'lucide-react'
import { getPins, pinItem, unpinItem, useAction, useQuery } from 'wasp/client/operations'
import { Tooltip, FOCUS_RING, DISABLED } from '@agenthix/ui/primitives'
import { useAttention } from '../../shared/components/AttentionDialog'
import type { PinKindName, PinnedItem } from '../pinTypes'
import { pressFailureWords } from '../../shared/failureWords'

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
  const { data: pins } = useQuery(getPins)
  const pin = useAction(pinItem)
  const unpin = useAction(unpinItem)
  const [busy, setBusy] = useState(false)
  const { show, dialog } = useAttention()

  const pinned = ((pins ?? []) as PinnedItem[]).some((p) => p.kind === kind && p.itemId === itemId)
  const label = pinned ? (says?.unpin ?? 'Unpin') : (says?.pin ?? 'Pin')

  const toggle = async () => {
    setBusy(true)
    try {
      await (pinned ? unpin({ kind, itemId }) : pin({ kind, itemId }))
    } catch (err) {
      show({ title: pinned ? 'It was not unpinned' : 'It was not pinned', text: pressFailureWords(err, 'Nothing was changed.'), retry: () => void toggle() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    {dialog}
    <Tooltip label={label} side="bottom">
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy || pins === undefined}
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
