/**
 * The warning on a project whose site's machine is nearly out of disk or memory (host-management spec §10):
 * "office-server is nearly out of disk; runs may fail. Your fleet admins have been told." A sentence only: the site's
 * health report, with its figures, never leaves hq towards a member.
 */
import type { Prisma } from '@prisma/client'
import { parseSiteHealth, nearlyOutText, type ProjectSiteShown } from '@agenthix/core'
import { displaySiteName } from '../../shared/siteName'
import { isFleetAdmin } from '../../fleet/fleetAdminRole'
import { filesAwayOf, lockOf } from '../filesAway'
import { GOING_CHANGE_SELECT, goingChangeOf, type ChangingSite } from '../scheduled/goingChange'
import { healthShortages } from '../siteStanding'

export type WarnedSite = { id: string; label: string; isDefault: boolean; status: string; health: unknown } & ChangingSite

/** Select this for a project's `executionSite`, and hand the row to `projectSiteAsShown`. */
export const WARNED_SITE_SELECT = {
  id: true, label: true, isDefault: true, status: true, health: true, lastSeenAt: true, scheduledChanges: GOING_CHANGE_SELECT,
} satisfies Prisma.ExecutionSiteSelect

export function siteWarning(site: WarnedSite): string | null {
  // A report from a site that is away says how it was, not how it is.
  if (site.status !== 'ONLINE') return null
  const health = parseSiteHealth(site.health)
  const short = health ? healthShortages(health) : []
  return short.length > 0 ? nearlyOutText(displaySiteName(site), short) : null
}

/** The project's site as a member is given it: its id, its name as shown, the warning, and why the project's
 * runs wait — nothing else of its health. */
export async function projectSiteAsShown(site: WarnedSite | null, projectId: string, readerId: string): Promise<ProjectSiteShown | null> {
  if (!site) return null
  const away = filesAwayOf(site, projectId)
  const lock = lockOf(site, projectId)
  const change = goingChangeOf(site)
  const machinesShown = (away || lock) && await isFleetAdmin(readerId)
  return {
    id: site.id, label: displaySiteName(site), warning: siteWarning(site),
    ...(away ? { filesAway: { since: away.since, ...(machinesShown ? { machine: away.machine } : {}) } } : {}),
    ...(lock ? { lock: { ...('since' in lock ? { since: lock.since } : { until: lock.until }), ...(machinesShown ? { from: lock.from, to: lock.to } : {}) } } : {}),
    ...(change ? { change } : {}),
  }
}
