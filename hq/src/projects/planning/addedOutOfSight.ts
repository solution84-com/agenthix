/**
 * Who put there what the reader can't see (access.md A16): the person and how many, never a task or its project. Who set
 * a task's parent or milestone is who last changed it in the task's Activity, else who made the task with it; where an
 * agent did, or no record is left, the person the task is for.
 */
import { prisma } from 'wasp/server'
import { usernames } from '../onBehalfOfOperations'
import type { OutOfSight } from './progress'

type Field = 'parentId' | 'milestoneId'

/** How many out of the reader's sight one person added, and how many of those tasks they put right here. */
export type AddedBy = { userId: string; name: string; count: number }
/** The same, for hq alone: `taskIds` are those they put right here, which Remove takes off. */
export type AddedByTasks = AddedBy & { taskIds: string[] }

async function addersOf(taskIds: string[], field: Field): Promise<Map<string, string>> {
  const rows = await prisma.$queryRaw<{ id: string; person: string }[]>`
    SELECT t.id, COALESCE(a."userId", t."onBehalfOfUserId") AS person FROM "Task" t LEFT JOIN LATERAL (
      SELECT "userId" FROM "TaskActivity" a
      WHERE a."taskId" = t.id AND (a.kind = 'CREATED' OR (a.kind = 'EDITED' AND jsonb_exists(a.detail->'fields', ${field})))
      ORDER BY (a.kind = 'EDITED') DESC, a."createdAt" DESC LIMIT 1
    ) a ON true
    WHERE t.id = ANY(${taskIds}::text[])`
  return new Map(rows.map(r => [r.id, r.person]))
}

/** `here`: what puts a task right here. One further down was put there by its parent, whichever it is. */
export async function addedOutOfSight(entries: readonly OutOfSight[], here: Field): Promise<AddedByTasks[]> {
  if (entries.length === 0) return []
  const direct = entries.filter(e => e.direct), further = entries.filter(e => !e.direct)
  const [byHere, byParent] = await Promise.all([addersOf(direct.map(e => e.taskId), here), addersOf(further.map(e => e.taskId), 'parentId')])
  const people = new Map<string, { count: number; taskIds: string[] }>()
  for (const e of entries) {
    const userId = (e.direct ? byHere : byParent).get(e.taskId)
    // Deleted since the plan was read.
    if (userId === undefined) continue
    const added = people.get(userId) ?? { count: 0, taskIds: [] }
    added.count += e.count
    if (e.direct) added.taskIds.push(e.taskId)
    people.set(userId, added)
  }
  const names = await usernames([...people.keys()])
  return [...people].map(([userId, a]) => ({ userId, name: names.get(userId) ?? 'A removed person', ...a }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}
