import { useEffect } from 'react'
import { recordOpen } from 'wasp/client/operations'
import type { RecentKindName } from '@agenthix/core'

/**
 * Records in HQ that the viewer opened this item (navigation, places.md L13), once each time its own page shows it:
 * the list panels' and switchers' Recent read the record. Nothing is recorded before the item is read; HQ refuses one
 * the viewer may not see without saying so. A failure is silent: Recent is a convenience, and never disturbs the page.
 */
export function useRecordOpen(kind: RecentKindName, itemId: string | null | undefined): void {
  useEffect(() => {
    if (!itemId) return
    try {
      void Promise.resolve(recordOpen({ kind, itemId })).catch(() => {})
    } catch { /* not recorded: Recent keeps its order */ }
  }, [kind, itemId])
}
