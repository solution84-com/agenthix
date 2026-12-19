/**
 * Reads a plan for `progress.ts` to work out: some tasks, what they are under and everything beneath them, in any
 * project, and the milestones any of them has. It reads what the reader can't see too, since every total counts it; only
 * `progress.ts` decides what of it is said. Each recursion gathers ids with `UNION`, which drops one it already has, so
 * each task is visited once and a circle written by hand ends (records.md RM11).
 */
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { planProjectsFilter, taskProjectsFilter } from '../taskAccess'
import { planOf, progressByState, type Plan, type PlanTask, type Progress, type Sees } from './progress'

type Row = Omit<PlanTask, 'start' | 'due'> & { planStart: Date | null; planFinish: Date | null }

const PLAN_TASKS = Prisma.sql`SELECT t.id, t."projectId", t.number, t.title, t."parentId", t."milestoneId", t."operationalSince", t.state::text AS state, t.archived, t."planStart", t."planFinish", t.rank, COALESCE(ty.kind::text, 'TASK') AS kind
  FROM "Task" t LEFT JOIN "TaskType" ty ON ty.id = t."typeId"`

/** The plan of these rows, with every milestone one of them has. */
async function withMilestones(rows: Row[]): Promise<Plan> {
  const ids = [...new Set(rows.flatMap(r => (r.milestoneId === null ? [] : [r.milestoneId])))]
  const milestones = await prisma.milestone.findMany({
    where: { id: { in: ids } }, select: { id: true, projectId: true, name: true, date: true, releasedAt: true },
  })
  return planOf(rows.map(({ planStart, planFinish, ...t }) => ({ ...t, start: planStart, due: planFinish })), milestones)
}

/** These tasks, everything beneath them, and what they are under. What is beside them is not there. */
export async function readPlanOf(taskIds: readonly string[]): Promise<Plan> {
  const ids = [...taskIds]
  return withMilestones(await prisma.$queryRaw<Row[]>`
    WITH RECURSIVE down AS (
      SELECT id FROM "Task" WHERE id = ANY(${ids}::text[])
      UNION SELECT c.id FROM "Task" c JOIN down ON c."parentId" = down.id
    ), up AS (
      SELECT id, "parentId" FROM "Task" WHERE id = ANY(${ids}::text[])
      UNION SELECT p.id, p."parentId" FROM "Task" p JOIN up ON p.id = up."parentId"
    )
    ${PLAN_TASKS} WHERE t.id IN (SELECT id FROM down UNION SELECT id FROM up) ORDER BY t."createdAt", t.id`)
}

/** How far what is beneath each of these is, for a list or a board, as `readerId` is told it; none for a task with nothing beneath it. */
export async function progressOfEach(taskIds: readonly string[], readerId: string): Promise<Map<string, Progress>> {
  if (taskIds.length === 0) return new Map()
  const [plan, projects] = await Promise.all([readPlanOf(taskIds), projectsSeenBy(readerId)])
  const sees = seesOf(projects)
  return new Map(taskIds.flatMap((id) => {
    const progress = progressByState(plan, id, sees)
    return progress.total > 0 ? [[id, progress]] : []
  }))
}

/** Everything with one of these milestones, and everything beneath it, whatever milestone that has of its own. */
export async function readPlanIn(milestoneIds: readonly string[]): Promise<Plan> {
  return withMilestones(await prisma.$queryRaw<Row[]>`
    WITH RECURSIVE down AS (
      SELECT id FROM "Task" WHERE "milestoneId" = ANY(${[...milestoneIds]}::text[])
      UNION SELECT c.id FROM "Task" c JOIN down ON c."parentId" = down.id
    )
    ${PLAN_TASKS} WHERE t.id IN (SELECT id FROM down) ORDER BY t."createdAt", t.id`)
}

/** These tasks and what they are under, for what each is due for; nothing beneath them, so no progress. */
export async function readPlanAbove(taskIds: readonly string[]): Promise<Plan> {
  return withMilestones(await prisma.$queryRaw<Row[]>`
    WITH RECURSIVE up AS (
      SELECT id, "parentId" FROM "Task" WHERE id = ANY(${[...taskIds]}::text[])
      UNION SELECT p.id, p."parentId" FROM "Task" p JOIN up ON p.id = up."parentId"
    )
    ${PLAN_TASKS} WHERE t.id IN (SELECT id FROM up)`)
}

/** The tasks of these projects with no milestone of their own, and what they are under. */
export async function readPlanOfNone(projectIds: readonly string[]): Promise<Plan> {
  const rows = await prisma.task.findMany({
    where: { projectId: { in: [...projectIds] }, milestoneId: null, operationalSince: null, archived: false }, select: { id: true },
  })
  return readPlanAbove(rows.map(r => r.id))
}

/** The tasks of these projects that are operational, by themselves or from what they are under. */
export async function operationalIn(projectIds: readonly string[]): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE down AS (
      SELECT id, "projectId" FROM "Task" WHERE "operationalSince" IS NOT NULL
      UNION SELECT c.id, c."projectId" FROM "Task" c JOIN down ON c."parentId" = down.id WHERE c."milestoneId" IS NULL
    )
    SELECT id FROM down WHERE "projectId" = ANY(${[...projectIds]}::text[])`
  return rows.map(r => r.id)
}

/** The milestones these projects' tasks are due for, their own or from what they are under, wherever either is. */
export async function milestonesDueFor(projectIds: readonly string[]): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE up AS (
      SELECT id, "parentId", "milestoneId", "operationalSince" FROM "Task" WHERE "projectId" = ANY(${[...projectIds]}::text[]) AND (NOT archived OR state = 'DONE')
      UNION SELECT p.id, p."parentId", p."milestoneId", p."operationalSince" FROM "Task" p JOIN up ON p.id = up."parentId" WHERE up."milestoneId" IS NULL AND up."operationalSince" IS NULL
    )
    SELECT DISTINCT "milestoneId" AS id FROM up WHERE "milestoneId" IS NOT NULL`
  return rows.map(r => r.id)
}

export type SeenProject = { id: string; key: string; name: string }

/** The projects whose tasks this person sees, read once and asked of every task in an answer. */
export async function projectsSeenBy(readerId: string): Promise<Map<string, SeenProject>> {
  const rows = await prisma.project.findMany({ where: taskProjectsFilter(readerId), select: { id: true, key: true, name: true } })
  return new Map(rows.map(p => [p.id, p]))
}

export const seesOf = (projects: ReadonlyMap<string, SeenProject>): Sees => new Set(projects.keys())

/** Those of them whose tasks this person adds and changes. */
export async function projectsPlannedBy(readerId: string): Promise<Sees> {
  return new Set((await prisma.project.findMany({ where: planProjectsFilter(readerId), select: { id: true } })).map(p => p.id))
}
