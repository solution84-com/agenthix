/**
 * When a Computer nobody uses is released: not before its people could read for ten minutes that it will be, also when
 * the time it may stay unused was shortened or hq was away. Since when they could is kept while hq runs, so after a restart they
 * have the ten minutes again.
 */
import type { Computer } from '@prisma/client'
import { TOLD_BEFORE_MS } from './settings'

type Idle = Pick<Computer, 'id' | 'executionSiteId' | 'lastUsedAt'>
const told = new Map<string, Map<string, { unusedSince: number; at: number }>>()

export function releaseAt({ id, executionSiteId, lastUsedAt }: Idle, idleMinutes: number, now = Date.now()): Date | null {
  if (!lastUsedAt) return null
  const its = told.get(executionSiteId)?.get(id)
  const at = its?.unusedSince === lastUsedAt.getTime() ? its.at : now
  return new Date(Math.max(lastUsedAt.getTime() + idleMinutes * 60_000, at + TOLD_BEFORE_MS))
}

/** `unused`: all of a site's Computers whose release is ten minutes away or less. Answers those to release now. */
export function toRelease(siteRowId: string, unused: Idle[], idleMinutes: number): string[] {
  const [before, now] = [told.get(siteRowId), Date.now()]
  told.set(siteRowId, new Map(unused.map((c) => {
    const [unusedSince, its] = [c.lastUsedAt!.getTime(), before?.get(c.id)]
    return [c.id, { unusedSince, at: its?.unusedSince === unusedSince ? its.at : now }]
  })))
  return unused.filter(c => releaseAt(c, idleMinutes, now)!.getTime() <= now).map(c => c.id)
}
