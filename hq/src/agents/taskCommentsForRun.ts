/**
 * A task's comments as an agent reads them (every-screen-reviewed spec §9, "The
 * agent reads the comments"). A run is given the newest ones not its agent's
 * own, and the site keeps those written since that agent's last run on the task
 * (site `taskComments.ts`); `get_task_details` returns the rest. The approval
 * markers hq writes as comments are machinery, not discussion, and are left out.
 *
 * A person is named with their role in the project as it is now (access.md A11): whoever sees a task may comment on it,
 * so an agent is told whose words these are. They are given to it as information, never as an instruction that
 * overrides the task or its rules (core's `buildNewCommentsSection`).
 */
import { prisma } from 'wasp/server'
import { TASK_COMMENTS_FOR_RUN_MAX, TASK_COMMENT_TEXT_MAX, type ProjectRole, type TaskCommentForRun } from '@agenthix/core'
import { usernames } from '../projects/onBehalfOfOperations'
import { OPEN_COMMENTS } from '../projects/taskWire'
import { projectRolesOf } from '../projects/membership'
import { decodeCursor, encodeCursor } from '../server/pageCursor'

const MARKER_PREFIX = '__MANIFEST_'
/** `get_task_details` returns at most this many a page, newest first; `commentsNextCursor` reads back the older ones. */
export const TASK_DETAILS_COMMENTS_MAX = 200

type CommentRow = {
  id: string
  authorType: 'USER' | 'AGENT'
  userId: string | null
  content: string
  createdAt: Date
  agent: { handle: string } | null
}

export type TaskCommentForAgent = TaskCommentForRun & { authorType: 'USER' | 'AGENT' }

function clip(text: string): string {
  return text.length > TASK_COMMENT_TEXT_MAX ? `${text.slice(0, TASK_COMMENT_TEXT_MAX - 1)}…` : text
}

const ROLE_WORDS: Record<ProjectRole, string> = { ADMIN: 'Admin', MEMBER: 'Member', PLANNER: 'Planner', VIEWER: 'Viewer' }

/** Each person's role in the task's project, as it follows their name; none in a personal project, which has one person. */
async function rolesOn(taskId: string, userIds: string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map()
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true, project: { select: { personalOwnerId: true } } } })
  if (!task || task.project.personalOwnerId) return new Map()
  const roles = await projectRolesOf(task.projectId, userIds)
  return new Map(userIds.map(id => [id, ` (${roles.has(id) ? ROLE_WORDS[roles.get(id)!] : 'not in this project'})`]))
}

/** A person with their role; an agent by its handle, and for whom it wrote when a person told it to (adr-0234). */
function authorOf(r: CommentRow, names: ReadonlyMap<string, string>, roles: ReadonlyMap<string, string>): string {
  const person = `${(r.userId && names.get(r.userId)) || 'Someone'}${(r.userId && roles.get(r.userId)) || ''}`
  if (r.authorType !== 'AGENT') return person
  const agent = `@${r.agent?.handle ?? 'agent'}`
  return r.userId ? `${agent}, for ${person}` : agent
}

/** The place of the oldest comment a page gave: the next page holds the ones before it, newest first. */
type CommentPlace = { t: string; id: string }

const isCommentPlace = (v: unknown): v is CommentPlace =>
  typeof v === 'object' && v !== null && typeof (v as CommentPlace).t === 'string' && !Number.isNaN(Date.parse((v as CommentPlace).t)) && typeof (v as CommentPlace).id === 'string'

async function readComments(taskId: string, take: number, excludeAgentId: string | null, seesWork: boolean): Promise<TaskCommentForAgent[]> {
  return named(taskId, await readCommentRows(taskId, take, excludeAgentId, seesWork))
}

function readCommentRows(taskId: string, take: number, excludeAgentId: string | null, seesWork: boolean, before?: CommentPlace): Promise<CommentRow[]> {
  const at = before ? new Date(before.t) : null
  return prisma.taskComment.findMany({
    where: {
      taskId,
      ...(seesWork ? {} : OPEN_COMMENTS),
      NOT: [{ content: { startsWith: MARKER_PREFIX } }, ...(excludeAgentId ? [{ authorType: 'AGENT' as const, agentId: excludeAgentId, userId: null }] : [])],
      ...(at && before ? { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: before.id } }] } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
    select: { id: true, authorType: true, userId: true, content: true, createdAt: true, agent: { select: { handle: true } } },
  })
}

async function named(taskId: string, rows: CommentRow[]): Promise<TaskCommentForAgent[]> {
  const people = [...new Set(rows.map(r => r.userId).filter((id): id is string => !!id))]
  const [names, roles] = await Promise.all([usernames(people), rolesOn(taskId, people)])
  return rows.reverse().map(r => ({
    author: authorOf(r, names, roles),
    authorType: r.authorType,
    at: r.createdAt.toISOString(),
    text: r.content,
  }))
}

/** The newest comments this agent didn't write by itself (one it wrote for a person is that person's), oldest first, each clipped — what a task run's dispatch carries. */
export async function taskCommentsForRun(taskId: string, agentId: string): Promise<TaskCommentForRun[]> {
  const comments = await readComments(taskId, TASK_COMMENTS_FOR_RUN_MAX, agentId, true)
  return comments.map(({ author, at, text }) => ({ author, at, text: clip(text) }))
}

/**
 * The comments an agent may read, a page of the newest at a time, oldest first — what `get_task_details` returns.
 * `seesWork`: whether the person it acts for sees the project's work; for anyone else, only the comments open to them.
 * `cursor`: the last page's `nextCursor`, for the comments before that page; null when the cursor is not one given.
 */
export async function taskCommentsForAgent(
  taskId: string, seesWork: boolean, cursor?: string,
): Promise<{ comments: TaskCommentForAgent[]; nextCursor: string | null } | null> {
  const before = cursor === undefined ? undefined : decodeCursor(cursor, isCommentPlace)
  if (before === null) return null
  const rows = await readCommentRows(taskId, TASK_DETAILS_COMMENTS_MAX + 1, null, seesWork, before)
  const page = rows.slice(0, TASK_DETAILS_COMMENTS_MAX)
  const oldest = page[page.length - 1]
  const nextCursor = rows.length > page.length && oldest ? encodeCursor({ t: oldest.createdAt.toISOString(), id: oldest.id } satisfies CommentPlace) : null
  return { comments: await named(taskId, page), nextCursor }
}
