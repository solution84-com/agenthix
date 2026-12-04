/**
 * Who creates a project in a team space (spaces spec S7, S9): its space admins only. An org admin is refused like
 * anyone else unless appointed the space's admin; the creator becomes the project's first admin, which is the
 * project's own fact, not the space's. A personal project is its person's own and is not made through here.
 */
import { HttpError, prisma } from 'wasp/server'
import { personById } from '../server/identity/people'
import { activeSpaceAdmins, spaceRoleOf } from './spaceMembership'

/** As `projectService` answers it, so a missing space and a person space read alike (S2). */
export const NO_SUCH_SPACE = 'That space does not exist. Choose a space for the project. Nothing was changed.'

function namesOf(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/** The team space a person may create a project in, with the site its new projects start on; refused otherwise. */
export async function requireMayCreateProjectIn(spaceId: string, userId: string): Promise<{ id: string; defaultSiteId: string | null }> {
  const space = await prisma.space.findUnique({ where: { id: spaceId }, select: { id: true, name: true, kind: true, defaultSiteId: true } })
  if (!space || space.kind !== 'TEAM') throw new HttpError(400, NO_SUCH_SPACE)
  if ((await spaceRoleOf(space.id, userId)) === 'ADMIN') return { id: space.id, defaultSiteId: space.defaultSiteId }
  const admins = await Promise.all((await activeSpaceAdmins(space.id)).map(id => personById(id)))
  const ask = admins.length > 0
    ? `Ask ${namesOf(admins.map(a => a.name))}.`
    : 'Ask an organisation admin.'
  throw new HttpError(403, `Only ${space.name}'s admins create its projects. ${ask} Nothing was changed.`)
}
