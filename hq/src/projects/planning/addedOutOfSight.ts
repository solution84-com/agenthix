/**
 * Who put there what the reader can't see (access.md A16): the person and how many, never a task, its project, or who it
 * is for. Who set a task's parent or milestone is who last changed it in the task's Activity, else who made the task with
 * it. What agents added is one group, and names none: an agent is named only where the reader sees what it did.
 */
import { prisma } from 'wasp/server'
import { usernames } from '../onBehalfOfOperations'
import type { OutOfSight } from './progress'

type Field = 'parentId' | 'milestoneId'

export const AN_AGENT = 'An agent'
/** The groups that are nobody by name: what agents added, and what has no record of who did. */
const UNNAMED: Record<string, string> = { agent: AN_AGENT, unknown: 'Someone' }

/** `addedBy`: what Remove names this group by: a person's id, or `agent` or `unknown`. `userId`: null for those two. */
export type AddedBy = { addedBy: string; userId: string | null; name: string; /** How many out of the reader's sight came with what they added. */ count: number }
/** The same, for hq alone: `taskIds` are those they put right here, which Remove takes off. */
export type AddedByTasks = AddedBy & { taskIds: string[] }

async function addersOf(taskIds: string[], field: Field): Promise<Map<string, string>> {
  const rows = await prisma.$queryRaw<{ id: string; person: string | null; agent: string | null }[]>`
    SELECT t.id, a."userId" AS person, a."agentId" AS agent FROM "Task" t LEFT JOIN LATERAL (
      SELECT "userId", "agentId" FROM "TaskActivity" a
      WHERE a."taskId" = t.id AND (a.kind = 'CREATED' OR (a.kind = 'EDITED' AND jsonb_exists(a.detail->'fields', ${field})))
      ORDER BY (a.kind = 'EDITED') DESC, a."createdAt" DESC LIMIT 1
    ) a ON true
    WHERE t.id = ANY(${taskIds}::text[])`
  return new Map(rows.map(r => [r.id, r.person ?? (r.agent ? 'agent' : 'unknown')]))
}

/** `here`: what puts a task right here. One further down was put there by its parent, whichever it is. */
export async function addedOutOfSight(entries: readonly OutOfSight[], here: Field): Promise<AddedByTasks[]> {
  if (entries.length === 0) return []
  const direct = entries.filter(e => e.direct), further = entries.filter(e => !e.direct)
  const [byHere, byParent] = await Promise.all([addersOf(direct.map(e => e.taskId), here), addersOf(further.map(e => e.taskId), 'parentId')])
  const groups = new Map<string, { count: number; taskIds: string[] }>()
  for (const e of entries) {
    const addedBy = (e.direct ? byHere : byParent).get(e.taskId)
    // Deleted since the plan was read.
    if (addedBy === undefined) continue
    const group = groups.get(addedBy) ?? { count: 0, taskIds: [] }
    group.count += e.count
    if (e.direct) group.taskIds.push(e.taskId)
    groups.set(addedBy, group)
  }
  const names = await usernames([...groups.keys()].filter(id => !(id in UNNAMED)))
  return [...groups].map(([addedBy, g]) => {
    const unnamed = UNNAMED[addedBy]
    return { addedBy, userId: unnamed ? null : addedBy, name: unnamed ?? names.get(addedBy) ?? 'A removed person', ...g }
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}
