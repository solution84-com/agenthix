/**
 * What is one person's alone stays apart from what others read, both ways (access.md A15). On a shared milestone or under a
 * shared task it would count in a total everyone sees, and nobody else could open it; a shared task on a private milestone
 * or under a private task would tell its people the name of that.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'

/** `ownerId`: whose alone the task or the milestone they go to is, null for a shared one. `words`: what a refusal says, for tasks that are private and for shared ones. */
export async function refuseAcross(projectIds: readonly string[], ownerId: string | null, words: { privateTask: string; sharedTask: string }, db: Pick<Prisma.TransactionClient, 'project'> = prisma): Promise<void> {
  const across = await db.project.findFirst({ where: { id: { in: [...projectIds] }, ...(ownerId === null ? { personalOwnerId: { not: null } } : { OR: [{ personalOwnerId: null }, { personalOwnerId: { not: ownerId } }] }) }, select: { personalOwnerId: true } })
  if (across) throw new HttpError(409, across.personalOwnerId === null ? words.sharedTask : words.privateTask)
}
