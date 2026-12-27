/**
 * Moving a project to another team space (spaces spec S20–S24; adr-0229). It is an org admin's act and nobody
 * else's, a space admin included, and it needs no take-over: it changes only which space the project is in, never its
 * members, work, agents, key, address, access level or anything published, and the org admin still reads none of it.
 * A personal project never moves and nothing moves into a person space (`requireMove`). A closed project moves (S18):
 * nothing here asks the project's standing.
 *
 * In one transaction the space changes, the move is recorded (`ProjectChange`, `MOVED`, from and to), and the
 * project's admins are told; nobody else is, so the notice never names a private project to someone outside it.
 */
import { HttpError, prisma } from 'wasp/server'
import type { MoveProject } from 'wasp/server/operations'
import { notificationsChanged } from '../server/personEvents'
import { PROJECT_MOVED_TYPE } from '../notifications/notificationKinds'
import { NOTHING_CHANGED } from './membership'
import { leaveRoomsNoLongerAllowed } from '../server/roomAccess'
import { sendBackUnseen } from '../questions/unseen'
import { requireMove, type MoveProjectArgs } from './moveProjectPreview'

type Ctx = { user?: { id: string } | null }

export type MoveProjectResult = { ok: true; key: string; from: { id: string; name: string }; to: { id: string; name: string } }

export const MOVED_NOTIFICATION_TITLE = (project: string, to: string) => `${project} moved to ${to}`

export const moveProject: MoveProject<MoveProjectArgs, MoveProjectResult> = async (args, context: Ctx) => {
  const { actorId, project, from, to } = await requireMove(args, context)
  const told = await prisma.$transaction(async tx => {
    // Compare-and-set: a move made meanwhile, from the same preview, records nothing twice.
    const { count } = await tx.project.updateMany({ where: { id: project.id, spaceId: from.id }, data: { spaceId: to.id } })
    if (count === 0) throw new HttpError(409, `${project.name} was moved meanwhile. ${NOTHING_CHANGED}`)
    await tx.projectChange.create({ data: { projectId: project.id, kind: 'MOVED', byId: actorId, fromSpaceId: from.id, toSpaceId: to.id } })
    const admins = await tx.projectMember.findMany({
      where: { projectId: project.id, role: 'ADMIN', userId: { not: actorId }, user: { deactivatedAt: null } },
      select: { userId: true },
    })
    // Fixed words and no person's name, as a take-over's notice (`takeOver.ts`): who moved it is the actor's id.
    await tx.notification.createMany({
      data: admins.map(a => ({
        userId: a.userId,
        type: PROJECT_MOVED_TYPE,
        title: MOVED_NOTIFICATION_TITLE(project.name, to.name),
        body: `An organisation admin moved it from ${from.name} to ${to.name}. Its members, work, agents, key, address and access level are unchanged.`,
        actionLabel: 'Open the project',
        actionUrl: `/projects/${project.key}`,
        actorId,
      })),
    })
    return admins.map(a => a.userId)
  })
  if (told.length) notificationsChanged(told)
  // Open to its space, it is now open to another one: the old one's people leave its tasks' rooms.
  void leaveRoomsNoLongerAllowed()
  await sendBackUnseen({ projectId: project.id })
  return { ok: true, key: project.key, from: { id: from.id, name: from.name }, to: { id: to.id, name: to.name } }
}
