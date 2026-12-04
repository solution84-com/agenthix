/**
 * The spaces hq makes itself (spaces spec S26, S26a; adr-0229): each person's own space, made with their account,
 * and General, the team space every project goes in when nobody chooses one. A space groups projects and owns
 * nothing; nothing here gives anyone anything inside a project.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { prisma } from 'wasp/server'

type Db = PrismaClient | Prisma.TransactionClient

export const GENERAL_SPACE_KEY = 'general'
export const GENERAL_SPACE_NAME = 'General'
export const PERSON_SPACE_NAME = 'Your space'

/** A person space's key: made from its person's id, unique, and never shown (Your space's address stays `/space`). */
export function personSpaceKey(userId: string): string {
  return `person-${userId}`
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002'
}

/**
 * The person's own space, made if it is missing; its id. Safe to race outside a transaction: the second maker meets
 * the unique `personOwnerId` and reads back the first one's.
 */
export async function ensurePersonSpace(userId: string, db: Db = prisma): Promise<string> {
  const found = await db.space.findUnique({ where: { personOwnerId: userId }, select: { id: true } })
  if (found) return found.id
  try {
    const made = await db.space.create({
      data: { name: PERSON_SPACE_NAME, key: personSpaceKey(userId), kind: 'PERSON', personOwnerId: userId },
      select: { id: true },
    })
    return made.id
  } catch (err) {
    if (!isUniqueViolation(err)) throw err
    const raced = await db.space.findUnique({ where: { personOwnerId: userId }, select: { id: true } })
    if (!raced) throw err
    return raced.id
  }
}

/** General's id, or null when there is none. */
export async function generalSpaceId(db: Db = prisma): Promise<string | null> {
  return (await db.space.findUnique({ where: { key: GENERAL_SPACE_KEY }, select: { id: true } }))?.id ?? null
}

/**
 * General, made if it is missing; its id. Made as the upgrade makes it: the organisation's admins as its admins and
 * every other active person as a member, so it always has an admin once the organisation has one (S8). At setup the
 * only person is the first admin, who becomes its admin.
 */
export async function ensureGeneralSpace(db: Db = prisma): Promise<string> {
  const found = await generalSpaceId(db)
  if (found) return found
  const people = await db.userSettings.findMany({
    where: { user: { deactivatedAt: null, erasedAt: null } },
    select: { userId: true, role: true },
  })
  try {
    const made = await db.space.create({
      data: {
        name: GENERAL_SPACE_NAME, key: GENERAL_SPACE_KEY, kind: 'TEAM',
        members: { create: people.map(p => ({ userId: p.userId, role: p.role === 'ADMIN' ? 'ADMIN' as const : 'MEMBER' as const })) },
      },
      select: { id: true },
    })
    return made.id
  } catch (err) {
    if (!isUniqueViolation(err)) throw err
    const raced = await generalSpaceId(db)
    if (!raced) throw err
    return raced
  }
}

/**
 * A person who joins the organisation becomes a member of General while it exists (S26), whatever their organisation
 * role: an org admin is never made a space's admin by being one (S9). Nothing when there is no General.
 */
export async function joinGeneral(userId: string, db: Db = prisma): Promise<void> {
  const spaceId = await generalSpaceId(db)
  if (!spaceId) return
  await db.spaceMember.createMany({ data: [{ spaceId, userId, role: 'MEMBER' }], skipDuplicates: true })
}
