/**
 * The outstanding operations that may be on one site, picked in the database, so that a site's connect reads its own
 * and not every site's. It only leaves out what is certainly another's: which site an operation with no run is on is
 * still settled by `resolveSiteIdForSession` and `resolveSiteIdForTask`, for each one read. So what has no place written
 * yet stays in, since one left out by mistake would wait for ever.
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'

const OUTSTANDING = Prisma.sql`o.state IN ('RUNNING', 'UNCERTAIN', 'ACCEPTED', 'QUEUED')`

const personsSite = (userId: Prisma.Sql) => Prisma.sql`(SELECT e."siteId" FROM "UserStoragePlacement" u JOIN "ExecutionSite" e ON e.id = u."siteId" WHERE u."userId" = ${userId})`
const projectsSite = (projectId: Prisma.Sql) => Prisma.sql`(SELECT e."siteId" FROM "Project" placed JOIN "ExecutionSite" e ON e.id = placed."executionSiteId" WHERE placed.id = ${projectId})`
const workspacesSite = (workspaceId: Prisma.Sql) => Prisma.sql`(SELECT e."siteId" FROM "WorkspacePlacement" w JOIN "ExecutionSite" e ON e.id = w."siteId" WHERE w."workspaceId" = ${workspaceId})`

/** A live preview on this site that a branch's runs go to (livePreviews/runs.ts). */
const previewHere = (siteId: string, which: Prisma.Sql) => Prisma.sql`EXISTS (
  SELECT 1 FROM "LivePreview" lp JOIN "ExecutionSite" e ON e.id = lp."executionSiteId"
  WHERE e."siteId" = ${siteId} AND lp."copyKind" = 'BUNDLE' AND lp.state IN ('RUNNING', 'PAUSED') AND ${which})`

/** Workers' briefs: those on a run here, and those with none whose session may work here. */
export async function workerOperationsFor(siteId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT o.id FROM "Operation" o JOIN "AgentSession" s ON s.id = o."workerSessionId"
    WHERE o.kind = 'WORKER' AND ${OUTSTANDING} AND (o."runId" IS NULL OR o."siteId" IS NULL) AND (
      s."taskId" IS NOT NULL
      OR COALESCE(CASE
        WHEN s."primaryOwnerType" IS NULL OR s."primaryOwnerId" IS NULL THEN ${personsSite(Prisma.sql`s."userId"`)}
        WHEN s."primaryWorkspaceId" IS NOT NULL THEN ${workspacesSite(Prisma.sql`s."primaryWorkspaceId"`)}
        WHEN s."primaryOwnerType" = 'project' THEN ${projectsSite(Prisma.sql`s."primaryOwnerId"`)}
        ELSE ${personsSite(Prisma.sql`s."primaryOwnerId"`)}
      END, ${siteId}) = ${siteId}
      OR ${previewHere(siteId, Prisma.sql`lp."workspaceId" = s."primaryWorkspaceId"`)}
    )
    UNION SELECT o.id FROM "Operation" o
    WHERE o.kind = 'WORKER' AND ${OUTSTANDING} AND o."siteId" = ${siteId} AND o."runId" IS NOT NULL AND o."workerSessionId" IS NOT NULL`
  return rows.map(r => r.id)
}

/** Task runs: those whose task may run here, but for one on a run of another site's, which is that site's to follow. */
export async function taskOperationsFor(siteId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT o.id FROM "Operation" o JOIN "Task" t ON t.id = o."taskId" JOIN "Project" p ON p.id = t."projectId"
    WHERE o.kind = 'TASK' AND ${OUTSTANDING} AND (o."runId" IS NULL OR o."siteId" = ${siteId}) AND (
      COALESCE(CASE
        WHEN p."personalSpace" AND p."personalOwnerId" IS NOT NULL THEN ${personsSite(Prisma.sql`p."personalOwnerId"`)}
        ELSE ${projectsSite(Prisma.sql`p.id`)}
      END, ${siteId}) = ${siteId}
      OR ${previewHere(siteId, Prisma.sql`lp."branchId" IN (SELECT b.id FROM "WorkspaceBranch" b WHERE b."taskId" = t.id AND b.state = 'OPEN')`)}
    )`
  return rows.map(r => r.id)
}
