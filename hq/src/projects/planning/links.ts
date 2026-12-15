/**
 * What the tasks of a roadmap wait for, and what waits for them, at whatever depth (roadmap.md RD8a). Each end is asked
 * about by itself: of a link the reader sees one end of they are told that there is one, and of one they see neither end of,
 * nothing (access.md A14).
 */
import { prisma } from 'wasp/server'
import { readPlanAbove } from './planRead'
import { isPlanned, type Plan, type PlanTask, type Sees } from './progress'

/** `waits` waits for `on`: two tasks, in any projects. */
type Link = { waits: PlanTask; on: PlanTask }
export type Links = { links: Link[]; /** Every end, and what each is under. */ plan: Plan }

/** Every link of these tasks, from either end: one query, whatever their number, and one for what the ends are under. */
export async function readLinks(taskIds: readonly string[]): Promise<Links> {
  const ids = [...taskIds]
  const rows = ids.length === 0 ? [] : await prisma.$queryRaw<{ taskId: string; blockedById: string }[]>`
    SELECT "taskId", "blockedById" FROM "TaskBlock" WHERE "taskId" = ANY(${ids}::text[]) OR "blockedById" = ANY(${ids}::text[]) ORDER BY "createdAt", "taskId", "blockedById"`
  const plan = await readPlanAbove([...new Set(rows.flatMap(r => [r.taskId, r.blockedById]))])
  return {
    plan,
    links: rows.flatMap((r) => {
      const waits = plan.tasks.get(r.taskId), on = plan.tasks.get(r.blockedById)
      return waits && on ? [{ waits, on }] : []
    }),
  }
}

/** Whether a link is there to a reader who sees both its ends: not where either was put away unfinished. */
export const isLive = ({ waits, on }: Link): boolean => isPlanned(waits) && isPlanned(on)

/**
 * The cards that wait for something outside themselves that isn't done: the filter Blocked (RD5a). One the reader can't
 * see counts whether it is done or not: they are told that it is there, and not that (A14). `cardOfTask`: the card a task
 * is in, of those shown.
 */
export function blockedCards({ links }: Links, sees: Sees, cardOfTask: (t: PlanTask) => string | null): Set<string> {
  return new Set(links.flatMap((link) => {
    const { waits, on } = link
    const card = sees.has(waits.projectId) && isPlanned(waits) && waits.state !== 'DONE' ? cardOfTask(waits) : null
    if (card === null) return []
    if (!sees.has(on.projectId)) return [card]
    return isPlanned(on) && on.state !== 'DONE' && cardOfTask(on) !== card ? [card] : []
  }))
}
