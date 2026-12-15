/** Whether a person can access a place now (adr-0206): a project whose
 * work they read, a project's tasks they see, or their own space. Asked at every read. */
import { projectStanding } from '../../projects/membership'
import { seesTasks } from '../../projects/taskAccess'
import { parsePlace } from '../sourcePlaces'

export async function canAccessPlace(place: string, userId: string): Promise<boolean> {
  const parsed = parsePlace(place)
  if (!parsed) return false
  switch (parsed.kind) {
    case 'person': return parsed.id === userId
    case 'tasks': return seesTasks(parsed.id, userId)
    case 'project': return (await projectStanding(parsed.id, userId)) !== 'none'
  }
}

/** The places of `places` the person can access now. */
export async function accessibleAmong(places: Iterable<string>, userId: string): Promise<Set<string>> {
  const accessible = new Set<string>()
  for (const place of new Set(places)) if (await canAccessPlace(place, userId)) accessible.add(place)
  return accessible
}
