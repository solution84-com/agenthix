/** What hq calls projects, asked once for each: how far a machine is with leaving is asked every few seconds. */
import type { HqLink } from '../hq/link'
import type { FleetAdmin } from './siteMachines'

const known = new Map<string, string>()

/** Those hq doesn't name are not in the answer. */
export async function projectNames({ link }: { link: HqLink }, ids: string[], { userId }: FleetAdmin): Promise<ReadonlyMap<string, string>> {
  const asked = ids.filter(id => !known.has(id))
  if (asked.length) {
    const { projects } = await link.call('project.names', { byUserId: userId, projectIds: asked }).catch(() => ({ projects: [] }))
    for (const p of projects) known.set(p.id, p.name)
  }
  return new Map(ids.flatMap(id => (known.has(id) ? [[id, known.get(id)!] as const] : [])))
}
