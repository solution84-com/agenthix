/**
 * What a person's connections were called, in every record of what was done through one: the name is their own words, so
 * it goes when they are erased. That it was a connection stays.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'

export const REMOVED_CONNECTION = 'A removed connection'

export function connectionNamesCleared(userId: string): Prisma.PrismaPromise<unknown>[] {
  const theirs = { userId, viaConnection: { not: null } }
  const cleared = { viaConnection: REMOVED_CONNECTION }
  return [
    prisma.projectEvent.updateMany({ where: theirs, data: cleared }),
    prisma.projectEvent.updateMany({ where: { decidedById: userId, decidedVia: { not: null } }, data: { decidedVia: REMOVED_CONNECTION } }),
    prisma.taskActivity.updateMany({ where: theirs, data: cleared }),
    prisma.taskComment.updateMany({ where: theirs, data: cleared }),
    prisma.milestoneActivity.updateMany({ where: theirs, data: cleared }),
    prisma.placeArtefact.updateMany({ where: { writtenById: userId, viaConnection: { not: null } }, data: cleared }),
    prisma.knowledgeChange.updateMany({ where: { actorUserId: userId, viaConnection: { not: null } }, data: cleared }),
    prisma.task.updateMany({ where: { queuedByUserId: userId, queuedViaConnection: { not: null } }, data: { queuedViaConnection: REMOVED_CONNECTION } }),
    // An "assigned" line names the connection a task went from and to in its detail (taskActivity.ts).
    prisma.$executeRaw`UPDATE "TaskActivity" SET "detail" = jsonb_set("detail", '{fromVia}', to_jsonb(${REMOVED_CONNECTION}::text)) WHERE "kind" = 'ASSIGNED' AND "detail"->>'fromUserId' = ${userId} AND "detail"->>'fromVia' IS NOT NULL`,
    prisma.$executeRaw`UPDATE "TaskActivity" SET "detail" = jsonb_set("detail", '{toVia}', to_jsonb(${REMOVED_CONNECTION}::text)) WHERE "kind" = 'ASSIGNED' AND "detail"->>'toUserId' = ${userId} AND "detail"->>'toVia' IS NOT NULL`,
  ]
}
