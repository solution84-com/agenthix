/**
 * Removing a person is never refused (spaces spec S9d; adr-0100 as amended). The org admin who removes them becomes
 * the next admin of each project they are the last admin of: a take-over (S9c), recorded and its members told, made
 * in Remove's one transaction, so no project is left without an admin and the person's access always ends.
 *
 * Remove names those projects by name only and never their members (S9b): once inside, the org admin may make one of
 * them admin as any admin can. Naming anyone else as a next admin is refused.
 *
 * A team space they are the only admin of is not taken over: it is left with "No admin", and an org admin appoints one
 * in its Settings (S8). Remove names those spaces beforehand so that comes as no surprise.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { GetRemovalHandovers } from 'wasp/server/operations'
import { requireRole } from '../server/identity/requireRole'
import { projectsLeftWithoutAnAdmin, NOTHING_CHANGED } from '../projects/membership'
import { takeOverIn } from '../projects/takeOver'
import { ACTIVE_PERSON } from '../server/identity/people'

type Tx = Prisma.TransactionClient
type Ctx = { user?: { id: string } | null }

/** A confirmation that the acting org admin becomes one project's next admin; naming anyone else is refused. */
export type NextAdminChoice = { projectId: string; userId: string }

export type LastAdminProject = { id: string; key: string; name: string }

export type LastAdminSpace = { id: string; key: string; name: string }

export type RemovalHandovers = {
  lastAdminOf: LastAdminProject[]
  /** The team spaces they are the only admin still in the organisation of; each is left with no admin. */
  lastAdminOfSpaces: LastAdminSpace[]
}

/** The projects the person is the last admin of, by name. */
export async function lastAdminProjects(userId: string): Promise<LastAdminProject[]> {
  return (await projectsLeftWithoutAnAdmin(userId))
    .map(({ id, key, name }) => ({ id, key, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The team spaces the person is an admin of with no other admin still in the organisation, by name. */
export async function lastAdminSpaces(userId: string): Promise<LastAdminSpace[]> {
  return prisma.space.findMany({
    where: {
      kind: 'TEAM',
      AND: [
        { members: { some: { userId, role: 'ADMIN' } } },
        { members: { none: { role: 'ADMIN', userId: { not: userId }, user: ACTIVE_PERSON } } },
      ],
    },
    select: { id: true, key: true, name: true },
    orderBy: { name: 'asc' },
  })
}

export const getRemovalHandovers: GetRemovalHandovers<{ userId: string }, RemovalHandovers> = async (args, context: Ctx) => {
  await requireRole(context, 'ADMIN', 'Removing a person')
  if (typeof args?.userId !== 'string' || !args.userId) throw new HttpError(400, 'A person is named by their id')
  const [lastAdminOf, lastAdminOfSpaces] = await Promise.all([lastAdminProjects(args.userId), lastAdminSpaces(args.userId)])
  return { lastAdminOf, lastAdminOfSpaces }
}

/**
 * Before Remove writes anything: each confirmation names one project the person is the last admin of, once, and the
 * acting org admin as its next admin. None is needed: the org admin becomes every such project's admin either way.
 */
export async function checkNextAdmins(userId: string, actorId: string, choices: unknown): Promise<void> {
  if (choices === undefined || choices === null) return
  if (!Array.isArray(choices)) throw new HttpError(400, `Next admins are a list of projects. ${NOTHING_CHANGED}`)
  const orphaned = new Set((await projectsLeftWithoutAnAdmin(userId)).map(p => p.id))
  const seen = new Set<string>()
  for (const c of choices) {
    const { projectId, userId: nextId } = (c ?? {}) as Record<string, unknown>
    if (typeof projectId !== 'string' || !orphaned.has(projectId) || seen.has(projectId)) {
      throw new HttpError(400, `A next admin is named for a project they are not the last admin of. ${NOTHING_CHANGED}`)
    }
    if (nextId !== actorId) {
      throw new HttpError(400, `You become the next admin of each project they are the last admin of; no one else can be named. ${NOTHING_CHANGED}`)
    }
    seen.add(projectId)
  }
}

/**
 * Inside Remove's transaction, before the person's memberships end: the org admin takes over each project they are
 * the last admin of, asked again here so no change since the dialog is missed. Returns the projects handed on and the
 * people told, for after it commits.
 */
export async function handOnIn(tx: Tx, userId: string, actorId: string): Promise<{ projectIds: string[]; told: string[] }> {
  const orphaned = await projectsLeftWithoutAnAdmin(userId, tx)
  const told: string[] = []
  for (const project of orphaned) told.push(...((await takeOverIn(tx, project, actorId)) ?? []))
  return { projectIds: orphaned.map(p => p.id), told }
}

/** After the person's memberships ended, still inside the transaction: every project handed on has an admin. */
export async function requireEveryProjectHasAnAdmin(tx: Tx, projectIds: string[]): Promise<void> {
  for (const projectId of projectIds) {
    if ((await tx.projectMember.count({ where: { projectId, role: 'ADMIN' } })) === 0) {
      throw new HttpError(409, `A project would be left without an admin. ${NOTHING_CHANGED}`)
    }
  }
}
