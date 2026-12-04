/**
 * "No admin" (spaces spec S8): a team space whose last admin left the organisation. Org admins see which, and appoint
 * one (`appointSpaceAdmin`). Only org admins are told; the space's name is a label everyone may read (S16), but who
 * manages it is theirs to repair.
 */
import { prisma } from 'wasp/server'
import type { GetSpacesWithNoAdmin } from 'wasp/server/operations'
import { requireRole } from '../server/identity/requireRole'
import { ACTIVE_PERSON } from '../server/identity/people'

export type SpaceWithNoAdmin = { id: string; name: string; key: string }

export async function spacesWithNoAdmin(): Promise<SpaceWithNoAdmin[]> {
  return prisma.space.findMany({
    where: { kind: 'TEAM', members: { none: { role: 'ADMIN', user: ACTIVE_PERSON } } },
    select: { id: true, name: true, key: true },
    orderBy: { name: 'asc' },
  })
}

export const getSpacesWithNoAdmin: GetSpacesWithNoAdmin<void, SpaceWithNoAdmin[]> = async (_args, context) => {
  await requireRole(context, 'ADMIN', 'Seeing which spaces have no admin')
  return spacesWithNoAdmin()
}
