import { useContext, type ReactNode } from 'react'
import { useQuery, getPanelList } from 'wasp/client/operations'
import type { PanelList } from '@agenthix/core'
import { ReadNudgesHeld } from '@agenthix/ui/attention'
import { ReadFailedLine } from '../../siteRead'

/** How many of the switchers' Recent HQ is asked for. */
export const SWITCHER_RECENT = 3

/**
 * The ids a switcher's Recent shows, from HQ's record of what the person opens (the same on every device), newest first
 * and never a pinned one. `ids` is null until that is read, so a list does not fall back to Your spaces or Your projects
 * and then change. When it could not be read, `failed` is true, the list shows Your spaces or Your projects, and `line`
 * goes under Recent, with Try again; null while the frame line says HQ is not answering.
 */
export function useSwitcherRecent(kind: 'SPACE' | 'PROJECT'): { ids: string[] | null; failed: boolean; line: ReactNode } {
  const held = useContext(ReadNudgesHeld)
  const { data, error, refetch } = useQuery(getPanelList, { kind, limit: SWITCHER_RECENT })
  if (data) return { ids: (data as PanelList).recent.map((item) => item.id), failed: false, line: null }
  return { ids: null, failed: !!error, line: error && !held ? <ReadFailedLine error={error} what="Recent" retry={() => { void refetch() }} /> : null }
}
