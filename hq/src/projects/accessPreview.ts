/**
 * What another choice of who can see a project's tasks changes (access.md A6a), counted before it is made: how many
 * people start or stop seeing them. Its admins' alone to ask, as the choice is. Counts only, never a name: the member
 * list is who was added, and everyone else is a group (adr-0232).
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { GetProjectAccessPreview } from 'wasp/server/operations'
import type { ProjectAccessLevel } from '@agenthix/core'
import { ACTIVE_PERSON } from '../server/identity/people'
import { hideOtherVisitors } from '../demo/visitors'
import { requireProjectAdmin } from './membership'
import { refuseOnPersonalProject } from './personalProject'
import { requireId } from './requireId'

type Ctx = { user?: { id: string } | null }

export type ProjectAccessPreview = {
  /** People not added to the project who will start to see its tasks, and who will stop. */
  gain: number
  lose: number
  /** Its tasks that are not archived. */
  tasks: number
}

/** From the narrowest: each level reaches everyone the one before it does. */
const LEVELS: readonly ProjectAccessLevel[] = ['PRIVATE', 'SPACE', 'OPEN']

/** The people the wider of two levels reaches and the narrower doesn't. */
function between(narrower: ProjectAccessLevel, wider: ProjectAccessLevel, spaceId: string): Prisma.UserWhereInput {
  const inSpace = { spaceMemberships: { some: { spaceId } } }
  if (wider === 'SPACE') return inSpace
  return narrower === 'SPACE' ? { NOT: inSpace } : {}
}

export const getProjectAccessPreview: GetProjectAccessPreview<{ projectId: string; accessLevel: ProjectAccessLevel }, ProjectAccessPreview> = async (args, context: Ctx) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const me = context.user.id
  const { projectId, accessLevel } = args
  requireId(projectId, 'project')
  if (typeof accessLevel !== 'string' || !LEVELS.includes(accessLevel)) throw new HttpError(400, 'An access level is OPEN, SPACE or PRIVATE')
  await requireProjectAdmin(projectId, me, "Changing this project's access level")
  await refuseOnPersonalProject(projectId, 'Changing the access level')
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { accessLevel: true, spaceId: true } })
  const wider = LEVELS.indexOf(accessLevel) - LEVELS.indexOf(project.accessLevel)
  const [narrow, wide] = wider > 0 ? [project.accessLevel, accessLevel] : [accessLevel, project.accessLevel]
  const [changed, tasks] = await Promise.all([
    wider === 0 ? 0 : prisma.user.count({
      where: { AND: [ACTIVE_PERSON, hideOtherVisitors(me), between(narrow, wide, project.spaceId), { projectMemberships: { none: { projectId } } }] },
    }),
    prisma.task.count({ where: { projectId, archived: false } }),
  ])
  return { gain: wider > 0 ? changed : 0, lose: wider < 0 ? changed : 0, tasks }
}
