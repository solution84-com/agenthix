/**
 * A change to a site that is going on now, as the screens of its projects say it: runs wait there while it lasts. The
 * same whether it was scheduled or began at once. It is said for as long as the site is not back, even after hq has
 * stopped holding runs for it (`holdEnds`), since they still can't start.
 */
import type { Prisma, ScheduledChange } from '@prisma/client'
import type { ScheduledChangeKind, SiteChangeShown } from '@agenthix/core'

/** The kinds that pause runs for a while; a suspended or erased site has words of its own (lifecycleWords.ts). */
export const PAUSING_KINDS: ScheduledChangeKind[] = ['upgrade', 'resize', 'restore', 'move']

/** Select this as an `executionSite`'s `scheduledChanges`, beside its `status` and `lastSeenAt`. */
export const GOING_CHANGE_SELECT = {
  where: { state: 'running', kind: { in: PAUSING_KINDS } }, orderBy: { at: 'desc' }, take: 1, select: { kind: true, at: true, resumedAt: true },
} satisfies Prisma.ExecutionSite$scheduledChangesArgs

export type ChangingSite = {
  status: string
  lastSeenAt?: Date | null
  scheduledChanges?: Pick<ScheduledChange, 'kind' | 'at' | 'resumedAt'>[]
}

export function goingChangeOf(site: ChangingSite): SiteChangeShown | null {
  const row = site.scheduledChanges?.[0]
  if (!row || site.status === 'REVOKED') return null
  // Its end may never have been heard. A site seen since runs were let go was back, whatever keeps it away now.
  if (row.resumedAt && (site.status === 'ONLINE' || (site.lastSeenAt && site.lastSeenAt > row.resumedAt))) return null
  return { kind: row.kind as ScheduledChangeKind, since: row.at.toISOString() }
}
