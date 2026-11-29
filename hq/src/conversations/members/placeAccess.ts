/** Whether a person can access a place now (adr-0206): a project they stand in, or their own space. Asked at every read. */
import { projectStanding } from '../../projects/membership'
import { parsePlace } from '../sourcePlaces'

export async function canAccessPlace(place: string, userId: string): Promise<boolean> {
  const parsed = parsePlace(place)
  if (!parsed) return false
  if (parsed.kind === 'person') return parsed.id === userId
  return (await projectStanding(parsed.id, userId)) !== 'none'
}

/** The places of `places` the person can access now. */
export async function accessibleAmong(places: Iterable<string>, userId: string): Promise<Set<string>> {
  const accessible = new Set<string>()
  for (const place of new Set(places)) if (await canAccessPlace(place, userId)) accessible.add(place)
  return accessible
}
