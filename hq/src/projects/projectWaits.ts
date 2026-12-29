import { HELD_FOR_MOVE_REASON } from '../agents/taskExecutionReasons'
import { lockOf } from '../sites/filesAway'
import { scheduledChangeHold } from '../sites/scheduled/runHold'

type Placed = { id: string; site: { siteId: string; status: string; health: unknown } | null }

/**
 * Of these projects, those whose runs wait for a change to their site, or a move of their files, going on now, with the
 * reason: what a task held as its site hung up for it is shown to wait for, not that the site can't be reached.
 */
export async function waitsOfProjects(projects: Placed[]): Promise<Map<string, string>> {
  const siteIds = [...new Set(projects.flatMap(p => (p.site ? [p.site.siteId] : [])))]
  const holds = new Map(await Promise.all(siteIds.map(async id => [id, (await scheduledChangeHold(id))?.reason] as const)))
  return new Map(projects.flatMap(({ id, site }) => {
    const reason = site && (holds.get(site.siteId) ?? (lockOf(site, id) ? HELD_FOR_MOVE_REASON : undefined))
    return reason ? [[id, reason] as const] : []
  }))
}
