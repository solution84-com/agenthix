/** Which agents a task may be given to (O2): one that can work in its project. */
import { HttpError, prisma } from 'wasp/server'
import { requireAgentOnProject } from '../resourceEntitlement'
import { personMayWorkInProject } from '../taskOnBehalfOf'
import type { Holder } from './holder'

/** An agent assigned to the project, or a connection still in use, of a person who works there, that reaches it. */
export async function requireMayHold(projectId: string, to: Holder): Promise<void> {
  if (!to) return
  if (to.kind === 'agent') return requireAgentOnProject(projectId, to.agentId)
  const connection = await personMayWorkInProject(projectId, to.userId) && await prisma.personConnection.findFirst({
    where: { id: to.connectionId, userId: to.userId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { allProjects: true, projectIds: true },
  })
  if (!connection || !(connection.allProjects || connection.projectIds.includes(projectId))) throw new HttpError(400, 'That connection can’t work in this project. Nothing was changed.')
}
