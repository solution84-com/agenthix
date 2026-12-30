import { peopleByIds } from '../server/identity/people'

/** What a fleet admin is told a project is called: another person's personal project by whose it is, never by its name. */
export async function namesForFleetAdmin(readerId: string, projects: { id: string; name: string; personalOwnerId: string | null }[]): Promise<Map<string, string>> {
  const othersOwn = (p: { personalOwnerId: string | null }) => p.personalOwnerId !== null && p.personalOwnerId !== readerId
  const owners = await peopleByIds(projects.filter(othersOwn).map(p => p.personalOwnerId!))
  return new Map(projects.map(p => [p.id, othersOwn(p) ? `A personal project of ${owners.get(p.personalOwnerId!)!.name}` : p.name]))
}
