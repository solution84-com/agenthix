/**
 * Which of a task's subtasks wait for another of them (tasks.md T22a): by a link of their own, or of something under one
 * to something under the other. Only a link with both ends in the reader's sight is read here (access.md A14), and it is
 * said only while neither end is done.
 */
import { prisma } from 'wasp/server'
import { beneath, isPlanned, type Plan, type PlanTask, type Sees } from './progress'

const isOpen = (t: PlanTask) => isPlanned(t) && t.state !== 'DONE'

/** The rows each row waits for, by id. `rows`: the subtasks the reader sees. */
export async function rowsWaitedFor(plan: Plan, rows: readonly string[], sees: Sees): Promise<Map<string, string[]>> {
  const rowOf = new Map(rows.flatMap(row => [plan.tasks.get(row)!, ...beneath(plan, row)].filter(t => sees.has(t.projectId) && isOpen(t)).map(t => [t.id, row] as const)))
  const ids = [...rowOf.keys()]
  const links = await prisma.$queryRaw<{ taskId: string; blockedById: string }[]>`
    SELECT "taskId", "blockedById" FROM "TaskBlock" WHERE "taskId" = ANY(${ids}::text[]) AND "blockedById" = ANY(${ids}::text[]) ORDER BY "createdAt", "blockedById"`
  const out = new Map<string, string[]>()
  for (const { taskId, blockedById } of links) {
    const from = rowOf.get(taskId)!, to = rowOf.get(blockedById)!, now = out.get(from) ?? []
    if (from !== to && !now.includes(to)) out.set(from, [...now, to])
  }
  return out
}
