/**
 * Take over administration (spaces spec S9c; adr-0062 as amended): an organisation admin makes themselves an admin
 * of a project that is not personal, in one confirmed act. It is the only way an org admin reaches inside a project
 * they are not in, so it is never quiet: the act is recorded (`ProjectChange`, `TAKEN_OVER`), every member is told,
 * and the org admin shows in the member list like any admin.
 *
 * It is a person's act only. No control-plane operation or agent tool reaches it, so no run takes a project over.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { requireRole } from '../server/identity/requireRole'
import { notificationsChanged } from '../server/personEvents'
import { partsMayHaveChanged } from '../server/partsChanged'
import { PROJECT_TAKEN_OVER_TYPE } from '../notifications/notificationKinds'
import { writePerson } from '../org/teams/writeThrough'
import { recordEvent } from '../events/record'
import { personActor } from './taskActivity'
import { requireId } from './requireId'
import { NOTHING_CHANGED } from './membership'

type Tx = Prisma.TransactionClient
type Ctx = { user?: { id: string } | null }

export type TakeOverProjectArgs = { projectId: string }
export type TakeOverProjectResult = { ok: true; key: string; alreadyAdmin: boolean }

export const TAKE_OVER_REFUSAL = `Only an organisation admin takes over a project. ${NOTHING_CHANGED}`

/**
 * Inside the caller's transaction: makes the org admin an admin of the project, records it and tells its other
 * members. Returns the people told, or null when the person is an admin already and nothing was done. The caller
 * has checked that the project is not personal, and calls `notificationsChanged` and `partsMayHaveChanged` once the
 * transaction commits.
 */
export async function takeOverIn(
  tx: Tx,
  project: { id: string; name: string; key: string },
  actorId: string,
): Promise<string[] | null> {
  const row = await tx.projectMember.findUnique({
    where: { projectId_userId: { projectId: project.id, userId: actorId } },
    select: { role: true },
  })
  if (row?.role === 'ADMIN') return null
  await writePerson(tx, project.id, actorId, 'ADMIN')
  await tx.projectChange.create({ data: { projectId: project.id, kind: 'TAKEN_OVER', byId: actorId } })
  if (!row) await recordEvent(tx, project.id, { kind: 'PEOPLE_ADDED', people: [actorId], tookOver: true }, personActor(actorId))
  const members = await tx.projectMember.findMany({
    where: { projectId: project.id, userId: { not: actorId }, user: { deactivatedAt: null } },
    select: { userId: true },
  })
  // Fixed words and no person's name: a notification is stored text, kept after the actor may be erased (adr-0100).
  // Who took it over is the actor's id, named when the notification is read.
  await tx.notification.createMany({
    data: members.map(m => ({
      userId: m.userId,
      type: PROJECT_TAKEN_OVER_TYPE,
      title: `An organisation admin took over ${project.name}`,
      body: `They are now one of ${project.name}'s admins, can read and change everything in it, and show in its members.`,
      actionLabel: 'See its members',
      actionUrl: `/projects/${project.key}?tool=members`,
      actorId,
    })),
  })
  return members.map(m => m.userId)
}

export const takeOverProject = async (args: TakeOverProjectArgs, context: Ctx): Promise<TakeOverProjectResult> => {
  await requireRole(context, 'ADMIN', 'Taking over a project', TAKE_OVER_REFUSAL)
  const actorId = context.user!.id
  const projectId = args?.projectId
  requireId(projectId, 'project')
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, key: true, personalOwnerId: true },
  })
  // A person's own project answers exactly as a missing one: an org admin never learns it exists (S9b).
  if (!project || project.personalOwnerId) throw new HttpError(404, 'Project not found')
  const told = await prisma.$transaction(tx => takeOverIn(tx, project, actorId))
  if (told) {
    notificationsChanged(told)
    partsMayHaveChanged([actorId])
  }
  return { ok: true, key: project.key, alreadyAdmin: told === null }
}
