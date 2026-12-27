/**
 * A task's activity to someone who sees the project's tasks and not its work (access.md A7): what changed in the plan,
 * comments open to them, and that a run started, finished, failed or stopped, with no reason, number or run. Each kind
 * is written here by name with what it says, so a new one reaches them only once it is added.
 */
import { prisma } from 'wasp/server'
import type { Prisma, TaskActivity, TaskActivityKind } from '@prisma/client'
import { OPEN_COMMENTS } from './taskWire'
import type { TaskActivityDetail } from './taskActivity'

/** The fields an edit may name; an edit of anything else, such as its model or its start time, is of the work. */
const PLAN_FIELDS: ReadonlySet<string> = new Set([
  'title', 'description', 'priority', 'labels', 'planStart', 'planFinish', 'parentId', 'subtasks', 'blockedBy', 'milestoneId', 'operational', 'productIds', 'sprintId', 'typeId', 'isEpic',
])
const isPlanField = (f: unknown): f is string => typeof f === 'string' && (PLAN_FIELDS.has(f) || f.startsWith('field:'))

const id = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** What a row of each kind says; null: it is left out. */
const SAYS: Partial<Record<TaskActivityKind, (detail: Record<string, unknown>, openComments: ReadonlySet<string>) => TaskActivityDetail | null>> = {
  CREATED: () => ({}),
  EDITED: (d) => {
    const fields = Array.isArray(d.fields) ? d.fields.filter(isPlanField) : []
    // What a line about subtasks is about goes with it, for who is named (taskActivityQueries.ts), which takes it out.
    return fields.length > 0 ? { fields, ...(Array.isArray(d.aboutTaskIds) ? { aboutTaskIds: d.aboutTaskIds as string[] } : {}) } : null
  },
  MOVED: d => ({ fromColumnId: id(d.fromColumnId), toColumnId: id(d.toColumnId) }),
  ASSIGNED: d => ({
    fromAgentId: id(d.fromAgentId), toAgentId: id(d.toAgentId),
    ...(id(d.fromUserId) ? { fromUserId: id(d.fromUserId)!, fromVia: id(d.fromVia) } : {}), ...(id(d.toUserId) ? { toUserId: id(d.toUserId)!, toVia: id(d.toVia) } : {}),
  }),
  OWNER_CHANGED: d => ({ ...(id(d.fromUserId) ? { fromUserId: id(d.fromUserId)! } : {}), ...(id(d.toUserId) ? { toUserId: id(d.toUserId)! } : {}) }),
  COMMENTED: (d, openComments) => {
    const commentId = id(d.commentId)
    return commentId !== null && openComments.has(commentId) ? { commentId, parentId: id(d.parentId) } : null
  },
  ARCHIVED: () => ({}),
  UNARCHIVED: () => ({}),
  RUN_STARTED: () => ({}),
  RUN_FINISHED: () => ({}),
  RUN_FAILED: () => ({}),
  RUN_STOPPED: () => ({}),
}
const KINDS = Object.keys(SAYS) as TaskActivityKind[]

/** A page of it, newest first. A page is short only when there is no more, as a page of all of it is. */
export async function plannedActivity(taskId: string, before: Date | null, limit: number): Promise<TaskActivity[]> {
  const openComments = new Set((await prisma.taskComment.findMany({ where: { taskId, ...OPEN_COMMENTS }, select: { id: true } })).map(c => c.id))
  const shown: TaskActivity[] = []
  let skip = 0
  while (shown.length < limit) {
    const rows = await prisma.taskActivity.findMany({
      where: { taskId, kind: { in: KINDS }, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit, skip,
    })
    for (const r of rows) {
      const detail = SAYS[r.kind]?.((r.detail ?? {}) as Record<string, unknown>, openComments) ?? null
      if (detail !== null) shown.push({ ...r, runId: null, detail: detail as Prisma.JsonValue })
    }
    if (rows.length < limit) break
    skip += limit
  }
  return shown.slice(0, limit)
}
