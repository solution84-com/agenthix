/**
 * Nobody raises their own role in a project (adr-0232, spaces spec S9c): its work comes from its admins, or from an
 * organisation admin taking the project over, which is recorded and told to its members. An organisation admin changes
 * other people's roles in a project they see (adr-0062), and their own there only downwards, directly or through a team.
 */
import { HttpError, prisma } from 'wasp/server'
import { higherRole, rises, type ProjectRole } from '../org/teams/teamRoles'
import { NOTHING_CHANGED } from './membership'

export const RAISING_ONESELF =
  `Nobody raises their own role in a project. An organisation admin takes the project over instead, which is recorded and told to its members. ${NOTHING_CHANGED}`

/** Asked inside the change's transaction, so a refusal leaves nothing of it. */
export function refuseRaisingOneself(change: { userId: string; before: ProjectRole | null; after: ProjectRole | null }, actorId: string): void {
  if (change.userId === actorId && rises(change.before, change.after)) throw new HttpError(403, RAISING_ONESELF)
}

/** The same for someone joining a team that is in these projects, where the change waits: a closed project's, until it is reopened. */
export async function refuseRaisingOneselfLater(teamId: string, projectIds: string[], actorId: string): Promise<void> {
  for (const projectId of projectIds) {
    const [team, row] = await Promise.all([
      prisma.projectTeam.findUnique({ where: { projectId_teamId: { projectId, teamId } }, select: { role: true } }),
      prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: actorId } }, select: { role: true } }),
    ])
    if (team) refuseRaisingOneself({ userId: actorId, before: row?.role ?? null, after: row ? higherRole(row.role, team.role) : team.role }, actorId)
  }
}
