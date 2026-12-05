import { useQuery, getPanelList } from 'wasp/client/operations'
import type { PanelList } from '@agenthix/core'

/** How many of the switchers' Recent HQ is asked for. */
export const SWITCHER_RECENT = 3

/**
 * The ids a switcher's Recent shows, from HQ's record of what the person opens (the same on every device), newest first
 * and never a pinned one. Null until that is read, so a list does not fall back to Your spaces or Your projects and then
 * change; a read that failed is an empty Recent, and the list falls back as it does for a person who has opened nothing.
 */
export function useSwitcherRecent(kind: 'SPACE' | 'PROJECT'): string[] | null {
  const { data, error } = useQuery(getPanelList, { kind, limit: SWITCHER_RECENT })
  if (data) return (data as PanelList).recent.map((item) => item.id)
  return error ? [] : null
}
