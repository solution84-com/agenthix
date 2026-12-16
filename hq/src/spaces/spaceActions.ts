/**
 * Making and arranging team spaces (spaces spec §3, S8, S9, S9a). An org admin creates a team space with its first
 * admins and changes its key, and appoints an admin when it has none; its own admins change its name, description
 * and default site. An org admin is not a space's admin by being one (S9). A person space is never made, renamed or
 * reached through these: it answers "Not found", as a missing space does (S2). Nothing here touches a project.
 */
import type { Prisma } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import type { AppointSpaceAdmin, ChangeSpaceKey, CreateSpace, UpdateSpace } from 'wasp/server/operations'
import { requireRole } from '../server/identity/requireRole'
import { GENERAL_SPACE_KEY } from './defaultSpaces'
import { checkedSpaceDescription, checkedSpaceKey, checkedSpaceName, keyTakenRefusal } from './spaceFields'
import { activeSpaceAdmins, requireSpaceAdmin, requireTeamSpace } from './spaceMembership'
import { lockSpace, requireOrgPeople } from './spacePeople'

type Ctx = { user?: { id: string } | null }

export type SpaceSummary = { id: string; name: string; key: string; description: string | null }

const SUMMARY = { id: true, name: true, key: true, description: true } as const

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === 'P2002'

function adminIdsOf(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new HttpError(400, 'A space needs at least one admin. Choose who manages it. Nothing was changed.')
  }
  if (value.some(v => typeof v !== 'string' || !v)) throw new HttpError(400, 'Each admin is named by their id. Nothing was changed.')
  return [...new Set(value as string[])]
}

export type CreateSpaceArgs = { name: string; key: string; description?: string | null; adminIds: string[] }

export const createSpace: CreateSpace<CreateSpaceArgs, SpaceSummary> = (args, context: Ctx) => createTeamSpace(args, context)

/** The action's checks and the space, for the action and for the agents' create_space alike. */
export async function createTeamSpace(args: CreateSpaceArgs, context: Ctx): Promise<SpaceSummary> {
  await requireRole(context, 'ADMIN', 'Creating a space', 'Creating a space is for an organisation admin. Nothing was changed.')
  const name = checkedSpaceName(args?.name)
  const key = checkedSpaceKey(args?.key)
  const description = checkedSpaceDescription(args?.description) ?? null
  const adminIds = adminIdsOf(args?.adminIds)
  await requireOrgPeople(adminIds)
  try {
    return await prisma.space.create({
      data: { name, key, description, kind: 'TEAM', members: { create: adminIds.map(userId => ({ userId, role: 'ADMIN' as const })) } },
      select: SUMMARY,
    })
  } catch (err) {
    if (isUniqueViolation(err)) throw keyTakenRefusal(key)
    throw err
  }
}

export type ChangeSpaceKeyArgs = { spaceId: string; key: string }

export const changeSpaceKey: ChangeSpaceKey<ChangeSpaceKeyArgs, SpaceSummary> = async (args, context: Ctx) => {
  await requireRole(context, 'ADMIN', "Changing a space's key", "Changing a space's key is for an organisation admin. Nothing was changed.")
  const space = await requireTeamSpace({ id: args?.spaceId })
  // hq finds General by its key, so General keeps it.
  if (space.key === GENERAL_SPACE_KEY) throw new HttpError(400, `General's key can't change. Nothing was changed.`)
  const key = checkedSpaceKey(args?.key)
  if (key === space.key) return { id: space.id, name: space.name, key: space.key, description: space.description }
  try {
    return await prisma.space.update({ where: { id: space.id }, data: { key }, select: SUMMARY })
  } catch (err) {
    if (isUniqueViolation(err)) throw keyTakenRefusal(key)
    throw err
  }
}

export type UpdateSpaceArgs = { spaceId: string; name?: string; description?: string | null; siteId?: string | null }

/** A space admin's own fields. `siteId` is the site's installation id, as the site picker gives it; null clears it. */
export const updateSpace: UpdateSpace<UpdateSpaceArgs, SpaceSummary> = async (args, context: Ctx) => {
  if (!context.user) throw new HttpError(401)
  const space = await requireTeamSpace({ id: args?.spaceId })
  await requireSpaceAdmin(space.id, context.user.id, 'Changing a space')
  const data: Prisma.SpaceUpdateInput = {}
  if (args.name !== undefined) data.name = checkedSpaceName(args.name)
  const description = checkedSpaceDescription(args.description)
  if (description !== undefined) data.description = description
  if (args.siteId !== undefined) {
    if (args.siteId === null) data.defaultSite = { disconnect: true }
    else {
      const site = typeof args.siteId === 'string' && args.siteId
        ? await prisma.executionSite.findUnique({ where: { siteId: args.siteId }, select: { id: true, status: true } })
        : null
      if (!site || site.status === 'REVOKED') throw new HttpError(400, 'That Execution Site is not available. Nothing was changed.')
      data.defaultSite = { connect: { id: site.id } }
    }
  }
  return prisma.space.update({ where: { id: space.id }, data, select: SUMMARY })
}

export type AppointSpaceAdminArgs = { spaceId: string; userId: string }

/**
 * An org admin appoints an admin to a team space that has none (S8, N17): its last admin left the organisation. While
 * it has an admin, its admins appoint others; an org admin who should manage it is appointed like anyone else (S9).
 */
export const appointSpaceAdmin: AppointSpaceAdmin<AppointSpaceAdminArgs, void> = async (args, context: Ctx) => {
  await requireRole(context, 'ADMIN', 'Appointing a space admin', "Appointing an admin to a space with none is for an organisation admin. Nothing was changed.")
  const space = await requireTeamSpace({ id: args?.spaceId })
  if (typeof args.userId !== 'string' || !args.userId) throw new HttpError(400, 'Name the person to appoint. Nothing was changed.')
  await requireOrgPeople([args.userId])
  await prisma.$transaction(async tx => {
    await lockSpace(tx, space.id)
    if ((await activeSpaceAdmins(space.id, tx)).length > 0) {
      throw new HttpError(409, `${space.name} has an admin, who adds its admins. Nothing was changed.`)
    }
    await tx.spaceMember.upsert({
      where: { spaceId_userId: { spaceId: space.id, userId: args.userId } },
      create: { spaceId: space.id, userId: args.userId, role: 'ADMIN' },
      update: { role: 'ADMIN' },
    })
  })
}
