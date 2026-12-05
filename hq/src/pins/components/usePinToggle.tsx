import { useState } from 'react'
import { getPins, pinItem, unpinItem, useAction, useQuery } from 'wasp/client/operations'
import { useAttention } from '../../shared/components/AttentionDialog'
import type { PinKindName, PinnedItem } from '../pinTypes'
import { pressFailureWords } from '../../shared/failureWords'

/**
 * One item's pin: whether it is pinned (`ready` once the pins are read), and the press that pins or unpins it. A
 * failure is said in a dialog with Try again; `dialog` must be drawn.
 */
export function usePinToggle(kind: PinKindName, itemId: string) {
  const { data: pins } = useQuery(getPins)
  const pin = useAction(pinItem)
  const unpin = useAction(unpinItem)
  const [busy, setBusy] = useState(false)
  const { show, dialog } = useAttention()

  const pinned = ((pins ?? []) as PinnedItem[]).some((p) => p.kind === kind && p.itemId === itemId)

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

  return { ready: pins !== undefined, pinned, busy, toggle, dialog }
}
