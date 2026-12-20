/**
 * Operational work, as the roadmap's lane and its page list it: the top operational task of each piece of work, open or
 * done. What is beneath one is in that one's count. The numbers and the few rows are worked out in the database, so
 * neither read loads more tasks than it shows.
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { planCards, type PlanCard, type Reader } from './planCards'
import { readPlanAbove, readPlanOf } from './planRead'
import { operationalOf, type Sees } from './progress'
import { datedIn, type RowDates } from './rowDates'
import { CARD_KINDS, cardsIn } from './sections'

export type OperationalTask = PlanCard & {
  /** When it became operational. */
  since: Date
  /** When it was done; null while it is open. */
  doneAt: Date | null
  /** When it is, for Timeline; left out of the others' reads. */
  dates?: RowDates
}
/** What the roadmap shows of it. `rows`: those in progress first, then the longest operational. */
export type OperationalLane = { open: number; /** Since when the longest of the open has been; null with none open. */ oldest: Date | null; done: number; rows: OperationalTask[] }

/** The most the roadmap lists; the rest are on the lane's own page. */
export const LANE_ROWS = 5

/**
 * `tops`: the operational tasks of these projects, by themselves or from above, that are in none other of them. One is in
 * another while that one is open, or once both are done, so what is still open under something finished, put away or out of
 * the reader's sight stands by itself. One put away unfinished is nobody's work.
 */
export const topsIn = (projectIds: Sees) => Prisma.sql`
  WITH RECURSIVE held AS (
    SELECT id, "operationalSince" AS since FROM "Task" WHERE "operationalSince" IS NOT NULL
    UNION SELECT c.id, held.since FROM "Task" c JOIN held ON c."parentId" = held.id WHERE c."milestoneId" IS NULL AND c."operationalSince" IS NULL
  ), op AS (
    SELECT t.id, t."projectId", t."parentId", t.state, held.since AS "operationalSince", t."doneAt", t.priority, t."assignedAgentId", t."columnId", t.title, t.number
    FROM held JOIN "Task" t ON t.id = held.id WHERE t."projectId" = ANY(${[...projectIds]}::text[]) AND (NOT t.archived OR t.state = 'DONE')
  ), up AS (
    SELECT op.id AS start, op.state AS "startState", p.id, p."parentId", p."milestoneId" FROM op JOIN "Task" p ON p.id = op."parentId"
    UNION SELECT up.start, up."startState", p.id, p."parentId", p."milestoneId" FROM up JOIN "Task" p ON p.id = up."parentId" WHERE up."milestoneId" IS NULL
  ), tops AS (
    SELECT * FROM op WHERE id NOT IN (SELECT up.start FROM up JOIN op above ON above.id = up.id WHERE above.state <> 'DONE' OR up."startState" = 'DONE')
  )`

export type Times = { id: string; since: Date; doneAt: Date | null }

/** These tasks as rows, in the order given, each with how far what is beneath it is. */
export async function rowsOf(found: readonly Times[], reader: Reader, dated = false): Promise<OperationalTask[]> {
  const ids = found.map(t => t.id), plan = await readPlanOf(ids), cards = await planCards(plan, ids, reader)
  const dates = dated ? datedIn(plan, reader.sees) : null
  return found.flatMap((t) => {
    const card = cards.get(t.id), task = plan.tasks.get(t.id)
    return card && task ? [{ ...card, since: t.since, doneAt: t.doneAt, ...(dates ? { dates: dates.dates(task) } : {}) }] : []
  })
}

/** The lane of each of these projects, by its id, or one for all of them, by ''. Where there has never been any, none. */
export async function readLanes(projectIds: Sees, reader: Reader, { apart, dates }: { apart: boolean; dates?: boolean }): Promise<Map<string, OperationalLane>> {
  if (projectIds.size === 0) return new Map()
  const part = apart ? Prisma.sql`"projectId"` : Prisma.sql`''`
  const [counts, firsts] = await Promise.all([
    prisma.$queryRaw<{ part: string; open: number; oldest: Date | null; done: number }[]>`${topsIn(projectIds)}
      SELECT ${part} AS part, count(*) FILTER (WHERE state <> 'DONE')::int AS open, min("operationalSince") FILTER (WHERE state <> 'DONE') AS oldest,
        count(*) FILTER (WHERE state = 'DONE')::int AS done FROM tops GROUP BY 1`,
    prisma.$queryRaw<(Times & { part: string })[]>`${topsIn(projectIds)}
      SELECT id, part, since, "doneAt" FROM (
        SELECT id, ${part} AS part, "operationalSince" AS since, "doneAt",
          row_number() OVER (PARTITION BY ${part} ORDER BY (state = 'IN_PROGRESS') DESC, "operationalSince", id) AS place
        FROM tops WHERE state <> 'DONE') ranked WHERE place <= ${LANE_ROWS} ORDER BY place`,
  ])
  const rows = new Map((await rowsOf(firsts, reader, dates)).map(r => [r.id, r]))
  return new Map(counts.map(({ part: of, ...count }) => [of, { ...count, rows: firsts.filter(f => f.part === of).flatMap(f => rows.get(f.id) ?? []) }]))
}

/**
 * The epics and initiatives of these products that are operational, open or done as the roadmap's own cards are, the longest
 * so first: each that is so by itself, and the topmost of those that take it from a task above.
 */
export async function operationalCards(productIds: ReadonlySet<string>, reader: Reader): Promise<PlanCard[]> {
  const found = await prisma.task.findMany({
    where: { milestoneId: null, archived: false, projectId: { in: [...reader.sees] }, type: { kind: { in: [...CARD_KINDS] } }, products: { some: { productId: { in: [...productIds] } } } },
    select: { id: true },
  })
  const above = await readPlanAbove(found.map(t => t.id)), cardOf = cardsIn(above, t => reader.sees.has(t.projectId))
  const ids = found.flatMap(({ id }) => {
    const is = operationalOf(above, id)
    return is && (is.holder.id === id || cardOf(id)?.id === id) ? [{ id, since: is.since }] : []
  }).sort((a, b) => a.since.getTime() - b.since.getTime() || (a.id < b.id ? -1 : 1)).map(t => t.id)
  const cards = await planCards(await readPlanOf(ids), ids, reader)
  return ids.flatMap(id => cards.get(id) ?? [])
}
