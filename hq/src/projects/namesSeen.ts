/**
 * A project's name as a person's own record shows it (spaces spec S13): their memories, connections, chats, runs and
 * the skills proposed for them each point at a project by id. While the person can see the project (a member, or one
 * open to them: `visibleProjectsFilter`), the record shows its name and key as they are now; once they cannot, it
 * says only that it is a project they have left.
 */
import { prisma } from 'wasp/server'
import { visibleProjectsFilter } from './membership'

/** What a person's own record calls a project they can no longer see. */
export const LEFT_PROJECT_NAME = "A project you've left"

export type SeenProject = { name: string; key: string | null }

/**
 * Each of these projects that still exists, by id: its name and key when the person can see it, else
 * `LEFT_PROJECT_NAME` and no key. A project that is gone is not in the map, so the caller says what it says of one.
 */
export async function projectsAsSeenBy(viewerId: string, ids: readonly string[]): Promise<Map<string, SeenProject>> {
  const wanted = [...new Set(ids)]
  if (wanted.length === 0) return new Map()
  const [all, seen] = await Promise.all([
    prisma.project.findMany({ where: { id: { in: wanted } }, select: { id: true } }),
    prisma.project.findMany({ where: { AND: [{ id: { in: wanted } }, visibleProjectsFilter(viewerId)] }, select: { id: true, name: true, key: true } }),
  ])
  const named = new Map(seen.map(p => [p.id, { name: p.name, key: p.key }]))
  return new Map(all.map(p => [p.id, named.get(p.id) ?? { name: LEFT_PROJECT_NAME, key: null }]))
}
