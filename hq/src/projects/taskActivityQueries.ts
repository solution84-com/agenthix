import { HttpError, prisma } from 'wasp/server'
import type { TaskActivity, TaskActivityKind } from '@prisma/client'
import { requireTaskReader, taskProjectsFilter } from './taskAccess'
import { AN_AGENT } from './planning/addedOutOfSight'
import { plannedActivity } from './taskActivityPlanned'
import { usernames } from './onBehalfOfOperations'
import { personWords } from './personWords'
import type { TaskActivityDetail } from './taskActivity'
import { questionActivity, type QuestionActivityRow } from '../questions/activity'

/** One line of a task's Activity: what happened, who did it by name ("You" for the reader), and when. */
export type TaskActivityRow = {
  id: string
  kind: TaskActivityKind
  /** 'person', 'agent', or 'hq' when HQ itself did it. */
  by: 'person' | 'agent' | 'hq'
  userId: string | null
  agentId: string | null
  /** The person's ("Claude Code, for Avery" through a connection) or agent's name, "An agent" where what it did was to a task the reader can't see; null for HQ. */
  name: string | null
  runId: string | null
  detail: TaskActivityDetail
  createdAt: Date
}

export const ACTIVITY_PAGE = 100

/**
 * The rows whose agent isn't named to this reader: a line about a task's subtasks, where they can't see every one it is
 * about (access.md A14). A milestone's Activity does the same (planning/milestoneActivityRead.ts).
 */
async function agentsUnnamed(rows: readonly TaskActivity[], readerId: string): Promise<(r: TaskActivity) => boolean> {
  const aboutOf = (r: TaskActivity): string[] | null => {
    const { fields, aboutTaskIds } = (r.detail ?? {}) as { fields?: string[]; aboutTaskIds?: string[] }
    return r.agentId && r.kind === 'EDITED' && fields?.includes('subtasks') ? aboutTaskIds ?? [] : null
  }
  const ids = [...new Set(rows.flatMap(r => aboutOf(r) ?? []))]
  const seen = new Set(ids.length === 0 ? [] : (await prisma.task.findMany({ where: { id: { in: ids }, project: taskProjectsFilter(readerId) }, select: { id: true } })).map(t => t.id))
  return (r) => {
    const about = aboutOf(r)
    return about !== null && (about.length === 0 || about.some(id => !seen.has(id)))
  }
}

/** What a row says, without what it was read by alone. */
function detailOf(detail: unknown, name: (userId: string, via: string | null) => string): TaskActivityDetail {
  const { aboutTaskIds: _about, ...said } = (detail ?? {}) as { aboutTaskIds?: unknown } & AssignedPeople
  return {
    ...said,
    ...(said.fromUserId ? { fromName: name(said.fromUserId, said.fromVia ?? null) } : {}), ...(said.toUserId ? { toName: name(said.toUserId, said.toVia ?? null) } : {}),
  } as TaskActivityDetail
}

/** The people an assignment names, by id. */
type AssignedPeople = { fromUserId?: string; fromVia?: string | null; toUserId?: string; toVia?: string | null }

/**
 * A task's activity, newest first, a page at a time: `before` is the oldest row's time already shown. Whoever sees
 * the task may read it: all of it where they read its project's work, else what taskActivityPlanned.ts lets through.
 */
export const getTaskActivity = async (
  args: { taskId: string; before?: string | null },
  context: { user?: { id: string } | null },
): Promise<Array<TaskActivityRow | QuestionActivityRow>> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof args?.taskId !== 'string' || !args.taskId) throw new HttpError(400, 'Name the task')
  const before = typeof args.before === 'string' ? new Date(args.before) : null
  if (before && Number.isNaN(before.getTime())) throw new HttpError(400, 'before is a time')
  const { seesWork } = await requireTaskReader(args.taskId, context.user.id)
  const rows = seesWork
    ? await prisma.taskActivity.findMany({
      where: { taskId: args.taskId, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ACTIVITY_PAGE,
    })
    : await plannedActivity(args.taskId, before, ACTIVITY_PAGE)
  const me = context.user.id
  const people = await usernames(rows.flatMap((r) => {
    const { fromUserId, toUserId } = (r.detail ?? {}) as AssignedPeople
    return [r.userId, fromUserId, toUserId].filter(id => typeof id === 'string')
  }))
  const unnamed = await agentsUnnamed(rows, me)
  const agentIds = [...new Set(rows.flatMap(r => (r.agentId ? [r.agentId] : [])))]
  const agents = new Map((await prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } })).map(a => [a.id, a.name]))
  const lines = rows.map((r): TaskActivityRow => ({
    id: r.id, kind: r.kind,
    by: r.userId ? 'person' : r.agentId ? 'agent' : 'hq',
    userId: r.userId, agentId: unnamed(r) ? null : r.agentId,
    name: r.userId ? personWords(r, me, people) : !r.agentId ? null : unnamed(r) ? AN_AGENT : agents.get(r.agentId) ?? 'A removed agent',
    runId: r.runId,
    detail: detailOf(r.detail, (userId, viaConnection) => personWords({ userId, viaConnection }, me, people)),
    createdAt: r.createdAt,
  }))
  // Each part has the newest of its own, so the newest of both together are a whole page.
  const asked = await questionActivity(args.taskId, before, ACTIVITY_PAGE, me)
  return [...lines, ...asked].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, ACTIVITY_PAGE)
}
