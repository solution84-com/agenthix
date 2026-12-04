/**
 * Who is in a team space, and in what role (spaces spec §3). These are the one reader of space membership for the
 * rest of hq. A space role is a fact about the space only: nothing here may feed `projectRole`, `projectStanding` or
 * any read of a project (S6, adr-0229). A person space has no members; it is its person's alone (S2).
 */
import type { Prisma, PrismaClient, SpaceRole } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import { ACTIVE_PERSON } from '../server/identity/people'

type Db = PrismaClient | Prisma.TransactionClient

/** What a missing space, a person space and a space the caller may not name all answer alike (S2). */
export const SPACE_NOT_FOUND = 'Not found'

/** The space's role for this person: `ADMIN`, `MEMBER`, or null when they are not in it. Team spaces only. */
export async function spaceRoleOf(spaceId: string, userId: string, db: Db = prisma): Promise<SpaceRole | null> {
  const row = await db.spaceMember.findUnique({
    where: { spaceId_userId: { spaceId, userId } },
    select: { role: true, space: { select: { kind: true } } },
  })
  return row && row.space.kind === 'TEAM' ? row.role : null
}

/** Whether the person is a member of the team space, in either role. A guest in one of its projects is not. */
export async function isSpaceMember(spaceId: string, userId: string, db: Db = prisma): Promise<boolean> {
  return (await spaceRoleOf(spaceId, userId, db)) !== null
}

export type TeamSpaceRow = { id: string; name: string; key: string; description: string | null; defaultSiteId: string | null }

const TEAM_SPACE_SELECT = { id: true, name: true, key: true, description: true, defaultSiteId: true } as const

/** A team space by id or key; a person space or a missing one is "Not found", alike, so neither can be told apart. */
export async function requireTeamSpace(where: { id: string } | { key: string }, db: Db = prisma): Promise<TeamSpaceRow> {
  const value = 'id' in where ? where.id : where.key
  if (typeof value !== 'string' || !value) throw new HttpError(404, SPACE_NOT_FOUND)
  const found = await db.space.findFirst({ where: { ...where, kind: 'TEAM' }, select: TEAM_SPACE_SELECT })
  if (!found) throw new HttpError(404, SPACE_NOT_FOUND)
  return found
}

/** The space's admins who are still in the organisation, oldest first. */
export async function activeSpaceAdmins(spaceId: string, db: Db = prisma): Promise<string[]> {
  const rows = await db.spaceMember.findMany({
    where: { spaceId, role: 'ADMIN', user: ACTIVE_PERSON },
    select: { userId: true },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map(r => r.userId)
}

/** Refuses anyone who is not one of the team space's admins: an org admin too, who is not one by being one (S9). */
export async function requireSpaceAdmin(spaceId: string, userId: string, what: string, db: Db = prisma): Promise<void> {
  if ((await spaceRoleOf(spaceId, userId, db)) !== 'ADMIN') {
    throw new HttpError(403, `${what} is for the space's admins. Nothing was changed.`)
  }
}
