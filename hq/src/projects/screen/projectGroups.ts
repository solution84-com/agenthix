import { spaceHref } from '../../shared/components/sidebar/spaceNav'

/**
 * The Projects page grouped by space (spaces screens N22): Your space first, then the spaces the person works in
 * (they are in at least one of its projects), then the spaces where they are in none of the projects they see, each
 * alphabetically. In each group the projects the person is in come before the others, and closed projects
 * are kept apart to be folded away. The order inside each part is the order given (latest activity first).
 */
export type GroupSpace = { id: string; key: string; name: string; kind: 'TEAM' | 'PERSON' }

export type SpaceGroup<P> = {
  space: GroupSpace | null
  /** The person is in at least one project here. */
  yours: boolean
  mine: P[]
  /** Open to them, and they are not in it. */
  others: P[]
  closed: P[]
}

type Groupable = { id: string; isMember: boolean; closedAt?: string | Date | null }

export function groupBySpace<P extends Groupable>(projects: readonly P[], spaceOf: ReadonlyMap<string, GroupSpace>): SpaceGroup<P>[] {
  const groups = new Map<string, SpaceGroup<P>>()
  for (const p of projects) {
    const space = spaceOf.get(p.id) ?? null
    const id = space?.id ?? ''
    let group = groups.get(id)
    if (!group) groups.set(id, group = { space, yours: false, mine: [], others: [], closed: [] })
    if (p.isMember) group.yours = true
    if (p.closedAt) group.closed.push(p)
    else if (p.isMember) group.mine.push(p)
    else group.others.push(p)
  }
  const rank = (g: SpaceGroup<P>) => (g.space?.kind === 'PERSON' ? 0 : !g.space ? 3 : g.yours ? 1 : 2)
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || (a.space?.name ?? '').localeCompare(b.space?.name ?? ''))
}

/** A group's heading: Your space, or the space's name. */
export function groupTitle(space: GroupSpace | null): string {
  if (!space) return 'Other projects'
  return space.kind === 'PERSON' ? 'Your space' : space.name
}

/** Where a group's heading goes: the space's Overview. */
export function groupHref(space: GroupSpace | null): string | null {
  if (!space) return null
  return spaceHref(space)
}

export type ProjectSpaceRow = GroupSpace & { projectIds: string[] }

/** Each project's space, from the one read that names them (`getProjectSpaces`, spaces spec S16). */
export function spaceOfProjects(rows: readonly ProjectSpaceRow[]): Map<string, GroupSpace> {
  const out = new Map<string, GroupSpace>()
  for (const { projectIds, ...space } of rows) for (const id of projectIds) out.set(id, space)
  return out
}
