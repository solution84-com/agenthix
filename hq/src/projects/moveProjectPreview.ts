/**
 * What moving a project to another team space changes, shown before the move (spaces spec S20, S21). Moving is an org
 * admin's act, so only an org admin asks; anyone else is refused before the project is read, and the refusal names
 * nothing. The only thing that changes is who reaches a project open to the space: the new space's members can now
 * see and join it, the old space's no longer can. Its members and anyone in both spaces keep what they had. Everything
 * else is unchanged, and the preview says so.
 *
 * Who gains and loses is always counted; the people are named only to someone who reads that space's People list, its
 * members (S12, S16), as `spaces/spacePeople.ts` decides. An org admin outside a space gets the count alone.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { GetProjectMovePreview } from 'wasp/server/operations'
import { requireRole } from '../server/identity/requireRole'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import type { PersonSummary } from '../server/identity/personSummary'
import { hideOtherVisitors } from '../demo/visitors'
import { isSpaceMember, requireTeamSpace } from '../spaces/spaceMembership'
import { NOTHING_CHANGED } from './membership'
import { requireId } from './requireId'

type Ctx = { user?: { id: string } | null }
type Db = Prisma.TransactionClient | typeof prisma

export type MoveProjectArgs = { projectId: string; toSpaceId: string }

export const MOVE_REFUSAL = `Only an organisation admin moves a project between spaces. ${NOTHING_CHANGED}`

/** What stays as it was, in the order the preview lists it (S21, S23). */
export const UNCHANGED_BY_A_MOVE = ['members', 'work', 'agents', 'key', 'address', 'access level', 'anything published'] as const

type Named = { id: string; key: string; name: string }

export type MoveAudience = { count: number; people: PersonSummary[] | null }

export type ProjectMovePreview = {
  project: Named
  from: Named
  to: Named
  /** Whether the project is open to its space, so the move changes who may see and join it. */
  openToTheSpace: boolean
  /** The new space's members who can now see and join it. */
  gain: MoveAudience
  /** The old space's members who no longer can. */
  lose: MoveAudience
  unchanged: string[]
}

export type MoveFacts = { project: Named & { accessLevel: string }; from: Named; to: Named }

/**
 * The gate the preview and the move share: an org admin, a project that is not personal and sits in a team space, and
 * another team space to go to. A personal project and a missing one answer alike, as a person space and a missing
 * space do, so an org admin never learns a person's project or space exists (S2, S9b).
 */
export async function requireMove(args: MoveProjectArgs | undefined, context: Ctx, db: Db = prisma): Promise<MoveFacts & { actorId: string }> {
  await requireRole(context, 'ADMIN', 'Moving a project', MOVE_REFUSAL)
  requireId(args?.projectId, 'project')
  requireId(args?.toSpaceId, 'space')
  const project = await db.project.findUnique({
    where: { id: args!.projectId },
    select: { id: true, key: true, name: true, accessLevel: true, personalOwnerId: true, space: { select: { id: true, key: true, name: true, kind: true } } },
  })
  if (!project || project.personalOwnerId !== null || project.space.kind !== 'TEAM') throw new HttpError(404, 'Project not found')
  const to = await requireTeamSpace({ id: args!.toSpaceId }, db)
  if (to.id === project.space.id) throw new HttpError(409, `${project.name} is in ${to.name} already. ${NOTHING_CHANGED}`)
  const { space, personalOwnerId: _p, ...named } = project
  return {
    actorId: context.user!.id,
    project: named,
    from: { id: space.id, key: space.key, name: space.name },
    to: { id: to.id, key: to.key, name: to.name },
  }
}

/** The active members of `spaceId` who are in neither `otherSpaceId` nor the project. */
async function onlyIn(spaceId: string, otherSpaceId: string, projectId: string, viewerId: string): Promise<string[]> {
  const rows = await prisma.spaceMember.findMany({
    where: {
      spaceId,
      user: {
        ...ACTIVE_PERSON,
        ...hideOtherVisitors(viewerId),
        spaceMemberships: { none: { spaceId: otherSpaceId } },
        projectMemberships: { none: { projectId } },
      },
    },
    select: { userId: true },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map(r => r.userId)
}

async function audience(userIds: string[], spaceId: string, viewerId: string): Promise<MoveAudience> {
  if (userIds.length === 0 || !(await isSpaceMember(spaceId, viewerId))) return { count: userIds.length, people: null }
  const people = await peopleByIds(userIds)
  return { count: userIds.length, people: userIds.flatMap(id => people.get(id) ?? []) }
}

export const getProjectMovePreview: GetProjectMovePreview<MoveProjectArgs, ProjectMovePreview> = async (args, context: Ctx) => {
  const { actorId, project, from, to } = await requireMove(args, context)
  const openToTheSpace = project.accessLevel === 'SPACE'
  const [gainIds, loseIds] = openToTheSpace
    ? await Promise.all([onlyIn(to.id, from.id, project.id, actorId), onlyIn(from.id, to.id, project.id, actorId)])
    : [[], []]
  const [gain, lose] = await Promise.all([audience(gainIds, to.id, actorId), audience(loseIds, from.id, actorId)])
  return {
    project: { id: project.id, key: project.key, name: project.name },
    from,
    to,
    openToTheSpace,
    gain,
    lose,
    unchanged: [...UNCHANGED_BY_A_MOVE],
  }
}
