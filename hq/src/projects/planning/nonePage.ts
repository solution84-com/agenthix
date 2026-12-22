/**
 * What has no milestone, a page at a time (roadmap.md RD4a): the rule `inNone` works out over a whole plan, asked of the
 * database, so that a page costs its own rows and not the list's. `nonePage.integration.test.ts` holds the two to
 * one answer.
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import type { MilestoneTotal, Sees } from './progress'
import { CARD_KINDS } from './sections'

/** `count`: how many there are in all. */
export type NonePage = { tasks: { id: string; parentId: string | null }[]; count: number }

const idsOf = (ids: Sees) => Prisma.sql`${[...ids]}::text[]`
const IS_BIG = Prisma.sql`COALESCE(ty.kind::text, 'TASK') = ANY(${[...CARD_KINDS]}::text[])`

/**
 * `here`: those of these projects' tasks, of those `which` asks for, that are due for nothing, themselves or from above,
 * and have no card above them. A task is climbed from only until something above it settles that.
 */
const hereOf = (projectIds: Sees, which: Prisma.Sql) => Prisma.sql`
  loose AS (
    SELECT t.id, t."parentId", t."projectId", t.number, t.state, t.rank, t."planStart", t."planFinish"
    FROM "Task" t LEFT JOIN "TaskType" ty ON ty.id = t."typeId" LEFT JOIN "Task" above ON above.id = t."parentId"
    WHERE t."projectId" = ANY(${idsOf(projectIds)}) AND t."milestoneId" IS NULL AND t."operationalSince" IS NULL AND NOT t.archived AND ${which}
  ), up AS (
    SELECT id AS "of", "parentId", false AS settled FROM loose WHERE "parentId" IS NOT NULL
    UNION SELECT up."of", p."parentId", p."milestoneId" IS NOT NULL OR p."operationalSince" IS NOT NULL
      OR (${IS_BIG} AND NOT p.archived AND p."projectId" = ANY(${idsOf(projectIds)}) AND p.id <> up."of")
    FROM up JOIN "Task" p ON p.id = up."parentId" LEFT JOIN "TaskType" ty ON ty.id = p."typeId" WHERE NOT up.settled
  ), here AS (
    SELECT * FROM loose WHERE NOT EXISTS (SELECT 1 FROM up WHERE up."of" = loose.id AND up.settled)
  )`

/** In no card, and with none of the others right above: `topsOf` of what is ungrouped. */
const topOf = (projectIds: Sees) => Prisma.sql`NOT ${IS_BIG} AND (above.id IS NULL OR above.archived OR above."projectId" <> ALL(${idsOf(projectIds)}))`

/** As `inOrder()` has them. */
const IN_ORDER = Prisma.sql`state = 'DONE', "planFinish" NULLS LAST, "projectId" COLLATE "C", rank COLLATE "C" NULLS LAST, number`

const pageOf = (rows: { id: string; parentId: string | null; count: number }[]): NonePage =>
  ({ tasks: rows.map(({ id, parentId }) => ({ id, parentId })), count: rows[0]?.count ?? 0 })

/** The first `limit` of the ungrouped ones' tops, in `inOrder`. */
export async function ungroupedTops(projectIds: Sees, limit: number): Promise<NonePage> {
  return pageOf(await prisma.$queryRaw`
    WITH RECURSIVE ${hereOf(projectIds, topOf(projectIds))}
    SELECT id, "parentId", (count(*) OVER ())::int AS count FROM here ORDER BY ${IN_ORDER} LIMIT ${limit}::bigint`)
}

/**
 * Those tops by their first day, as `Dated.byDate` has them: a task's own before that of what the reader sees beneath it.
 * Past the last of them, `count` is 0. Its rows are grouped once and joined to nothing after: how many there will be is
 * guessed far too low for a join to be planned well.
 */
export async function ungroupedTopsByDate(projectIds: Sees, sees: Sees, skip: number, take: number): Promise<NonePage> {
  return pageOf(await prisma.$queryRaw`
    WITH RECURSIVE ${hereOf(projectIds, topOf(projectIds))}, down AS (
      SELECT id AS "of", id, "planStart" IS NULL AND "planFinish" IS NULL AS undated FROM here
      UNION SELECT down."of", c.id, true FROM "Task" c JOIN down ON c."parentId" = down.id WHERE down.undated
    )
    SELECT down."of" AS id, max(t."parentId") FILTER (WHERE t.id = down."of") AS "parentId", (count(*) OVER ())::int AS count
    FROM down JOIN "Task" t ON t.id = down.id GROUP BY down."of"
    ORDER BY COALESCE(
      min(COALESCE(t."planStart", t."planFinish")) FILTER (WHERE t.id = down."of"),
      min(LEAST(t."planStart", t."planFinish")) FILTER (WHERE t.id <> down."of" AND (NOT t.archived OR t.state = 'DONE') AND t."projectId" = ANY(${idsOf(sees)}))
    ) NULLS LAST, max(t."projectId" COLLATE "C") FILTER (WHERE t.id = down."of"), max(t.number) FILTER (WHERE t.id = down."of")
    LIMIT ${take}::bigint OFFSET ${skip}::bigint`)
}

/** The cards of what has no milestone, in `inOrder`. */
export async function cardsOfNone(projectIds: Sees): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`WITH RECURSIVE ${hereOf(projectIds, IS_BIG)} SELECT id FROM here ORDER BY ${IN_ORDER}`
  return rows.map(r => r.id)
}

/** How many are in no card, and how many of them done. None is at risk: with no milestone, there is nothing to be late for. */
export async function totalUngrouped(projectIds: Sees): Promise<MilestoneTotal> {
  const [row] = await prisma.$queryRaw<{ done: number; total: number }[]>`
    WITH RECURSIVE ${hereOf(projectIds, Prisma.sql`NOT ${IS_BIG}`)}
    SELECT (count(*) FILTER (WHERE state = 'DONE'))::int AS done, count(*)::int AS total FROM here`
  return { done: row!.done, total: row!.total, atRisk: 0 }
}
