/**
 * A team space's people (spaces spec §3, S8, S12, N16). Its admins add anyone in the organisation, make and unmake
 * admins, and remove people; a space always keeps an admin, so removing or demoting the last one is refused with the
 * reason. Its People list is its members only, never a project's (S12), and only its members read it (S16).
 * A space role counts in no project (S6): nothing here writes or reads a project's members.
 */
import type { Prisma, SpaceRole } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import type { AddSpaceMember, GetSpacePeople, RemoveSpaceMember, SetSpaceMemberRole } from 'wasp/server/operations'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import type { PersonSummary } from '../server/identity/personSummary'
import { leaveRoomsNoLongerAllowed } from '../server/roomAccess'
import { sendBackUnseen } from '../questions/unseen'
import { hideOtherVisitors } from '../demo/visitors'
import { activeSpaceAdmins, requireSpaceAdmin, requireTeamSpace, spaceRoleOf } from './spaceMembership'

type Ctx = { user?: { id: string } | null }
type Tx = Prisma.TransactionClient

const NOTHING_CHANGED = 'Nothing was changed.'
const ROLES: readonly SpaceRole[] = ['ADMIN', 'MEMBER']

/** Holds the space's row for the rest of the transaction, so two changes to its admins can't both pass the S8 check. */
export async function lockSpace(tx: Tx, spaceId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Space" WHERE id = ${spaceId} FOR UPDATE`
}

/** Refuses anyone who is not a person in the organisation now: an account with an organisation role, not left. */
export async function requireOrgPeople(userIds: readonly string[]): Promise<void> {
  const found = await prisma.user.count({ where: { id: { in: [...userIds] }, ...ACTIVE_PERSON, erasedAt: null, settings: { isNot: null } } })
  if (found !== userIds.length) throw new HttpError(400, `Only people in the organisation can be in a space. ${NOTHING_CHANGED}`)
}

function checkedRole(role: unknown): SpaceRole {
  if (!ROLES.includes(role as SpaceRole)) throw new HttpError(400, `A space role is ADMIN or MEMBER. ${NOTHING_CHANGED}`)
  return role as SpaceRole
}

function checkedUserId(userId: unknown): string {
  if (typeof userId !== 'string' || !userId) throw new HttpError(400, `Name the person. ${NOTHING_CHANGED}`)
  return userId
}

/** S8: what the space would have left if this person stopped being an admin. Refused when it is none. */
async function refuseLeavingNoAdmin(tx: Tx, space: { id: string; name: string }, userId: string, act: string): Promise<void> {
  const others = (await activeSpaceAdmins(space.id, tx)).filter(id => id !== userId)
  if (others.length === 0) {
    throw new HttpError(400, `${act}: ${space.name} needs at least one admin. Make someone else an admin first. ${NOTHING_CHANGED}`)
  }
}

export type AddSpaceMemberArgs = { spaceId: string; userId: string; role?: SpaceRole }

export const addSpaceMember: AddSpaceMember<AddSpaceMemberArgs, void> = async (args, context: Ctx) => {
  if (!context.user) throw new HttpError(401)
  const space = await requireTeamSpace({ id: args?.spaceId })
  await requireSpaceAdmin(space.id, context.user.id, "Adding someone to a space")
  const userId = checkedUserId(args.userId)
  const role = args.role === undefined ? 'MEMBER' : checkedRole(args.role)
  await requireOrgPeople([userId])
  if (await spaceRoleOf(space.id, userId)) throw new HttpError(409, `They are already in ${space.name}. ${NOTHING_CHANGED}`)
  await prisma.spaceMember.createMany({ data: [{ spaceId: space.id, userId, role }], skipDuplicates: true })
}

export type SetSpaceMemberRoleArgs = { spaceId: string; userId: string; role: SpaceRole }

export const setSpaceMemberRole: SetSpaceMemberRole<SetSpaceMemberRoleArgs, void> = async (args, context: Ctx) => {
  if (!context.user) throw new HttpError(401)
  const space = await requireTeamSpace({ id: args?.spaceId })
  await requireSpaceAdmin(space.id, context.user.id, "Changing someone's space role")
  const userId = checkedUserId(args.userId)
  const role = checkedRole(args.role)
  await prisma.$transaction(async tx => {
    await lockSpace(tx, space.id)
    const current = await spaceRoleOf(space.id, userId, tx)
    if (!current) throw new HttpError(404, `That person is not in ${space.name}. ${NOTHING_CHANGED}`)
    if (current === role) return
    if (current === 'ADMIN') await refuseLeavingNoAdmin(tx, space, userId, 'Not demoted')
    await tx.spaceMember.update({ where: { spaceId_userId: { spaceId: space.id, userId } }, data: { role } })
  })
}

export type RemoveSpaceMemberArgs = { spaceId: string; userId: string }

export const removeSpaceMember: RemoveSpaceMember<RemoveSpaceMemberArgs, void> = async (args, context: Ctx) => {
  if (!context.user) throw new HttpError(401)
  const space = await requireTeamSpace({ id: args?.spaceId })
  await requireSpaceAdmin(space.id, context.user.id, 'Removing someone from a space')
  const userId = checkedUserId(args.userId)
  await prisma.$transaction(async tx => {
    await lockSpace(tx, space.id)
    const current = await spaceRoleOf(space.id, userId, tx)
    if (!current) throw new HttpError(404, `That person is not in ${space.name}. ${NOTHING_CHANGED}`)
    if (current === 'ADMIN') await refuseLeavingNoAdmin(tx, space, userId, 'Not removed')
    await tx.spaceMember.delete({ where: { spaceId_userId: { spaceId: space.id, userId } } })
  })
  // The tasks of its projects open to the space are no longer open to them.
  void leaveRoomsNoLongerAllowed([userId])
  await sendBackUnseen({ forUserId: userId })
}

export type SpacePerson = PersonSummary & { role: SpaceRole }
export type SpacePeople = { spaceId: string; people: SpacePerson[]; youAreAdmin: boolean }

/**
 * A team space's People (S12): its members with their space role, admins first, never a project's members. Only its
 * members read it (S16): a guest in one of its projects, someone in nothing there and an org admin who is not in it
 * are refused; the space's name and admins reach them on its other pages.
 */
export const getSpacePeople: GetSpacePeople<{ key: string }, SpacePeople> = async (args, context: Ctx) => {
  if (!context.user) throw new HttpError(401)
  const space = await requireTeamSpace({ key: args?.key })
  const mine = await spaceRoleOf(space.id, context.user.id)
  if (!mine) throw new HttpError(403, `${space.name}'s people are shown to its members.`)
  const rows = await prisma.spaceMember.findMany({
    where: { spaceId: space.id, user: { ...ACTIVE_PERSON, ...hideOtherVisitors(context.user.id) } },
    select: { userId: true, role: true },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  })
  const people = await peopleByIds(rows.map(r => r.userId))
  return {
    spaceId: space.id,
    people: rows.map(r => ({ ...people.get(r.userId)!, role: r.role })),
    youAreAdmin: mine === 'ADMIN',
  }
}
