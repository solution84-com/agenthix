import { prisma } from 'wasp/server'
import { seesTasks } from '../projects/taskAccess'
import { ControlPlaneError } from '../server/controlplane/types'
import { ACTIVE_PERSON } from '../server/identity/people'

/** Someone named by their handle or id. One who isn't there and one who can't see the project are answered alike. */
export async function personIn(projectId: string, words: string): Promise<string> {
  const given = words.trim().replace(/^@/, '')
  const found = await prisma.user.findFirst({
    where: { ...ACTIVE_PERSON, OR: [{ id: given }, { auth: { identities: { some: { providerUserId: given.toLowerCase() } } } }] }, select: { id: true },
  })
  if (!found || !(await seesTasks(projectId, found.id))) throw new ControlPlaneError('not_found', 'forPerson names nobody who sees this project. Nothing was asked.')
  return found.id
}
