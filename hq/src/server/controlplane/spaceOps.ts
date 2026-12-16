/**
 * list_spaces and create_space. list_spaces — the organisation's team spaces, which everyone in it sees (spaces spec S16), by key and id, with the
 * caller's role in each and whether they may make projects there (only a space's admins do, S7). A person's own space
 * is never listed: its key is made from its person's id and never shown, and no project is made there through a tool.
 */
import { prisma } from 'wasp/server'
import type { CallerContext } from './types'
import { actingPerson } from './runPerson'
import { requireRoleFloor } from './authorize'
import { asControlPlane } from './asControlPlane'
import { createTeamSpace } from '../../spaces/spaceActions'

export async function listSpacesOp(ctx: CallerContext, _args: unknown) {
  const { userId } = await actingPerson(ctx, 'list_spaces')
  const [spaces, mine] = await Promise.all([
    prisma.space.findMany({ where: { kind: 'TEAM' }, orderBy: { name: 'asc' }, select: { id: true, key: true, name: true } }),
    prisma.spaceMember.findMany({ where: { userId, space: { kind: 'TEAM' } }, select: { spaceId: true, role: true } }),
  ])
  const roles = new Map(mine.map(m => [m.spaceId, m.role]))
  return {
    spaces: spaces.map(s => {
      const yourRole = roles.get(s.id) ?? null
      return { spaceId: s.id, key: s.key, name: s.name, yourRole, mayCreateProjects: yourRole === 'ADMIN' }
    }),
    source: 'local',
  }
}

interface CreateSpaceArgs {
  name: string
  key: string
  description?: string | null
  /** Its first admins, by id; the person the call is for when left out. */
  adminIds?: string[]
}

/**
 * create_space — a team space, made by hq's own action (spaceActions.ts), so its checks are the screen's: an
 * organisation admin only, the key and name rules, a key taken refused, and its first admins people of the
 * organisation. An org admin is not a space's admin by being one, so the call names its admins; left out, the person
 * the call is for is its one admin.
 */
export async function createSpaceOp(ctx: CallerContext, args: CreateSpaceArgs) {
  await requireRoleFloor(ctx, 'create_space')
  const { userId } = await actingPerson(ctx, 'create_space')
  const adminIds = args.adminIds === undefined ? [userId] : args.adminIds
  const space = await asControlPlane(() => createTeamSpace({ name: args.name, key: args.key, description: args.description, adminIds }, { user: { id: userId } }))
  return { success: true, spaceId: space.id, key: space.key, name: space.name, message: `Space '${space.name}' created`, source: 'local' }
}
