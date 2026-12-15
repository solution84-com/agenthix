/**
 * Task State Service
 * ==================
 * Task comments. No auth, no HTTP. Re-exported from `projectService`. A task's
 * run state is the system's alone (TaskRunner, the status listener); closing a
 * task is a move into a done column (taskService.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import { recordTaskActivity } from './taskActivity'
import { OPEN_COMMENTS } from './taskWire'

/** What hq writes as a comment to carry a tool request or its denial: a record of the run, not someone commenting. */
const RUN_MARKER = /^__MANIFEST_[A-Z]+__/

/** A reply's comment is a top-level comment of the same task: replies go one level deep. */
async function requireReplyParent(taskId: string, parentId: string): Promise<void> {
  const parent = await prisma.taskComment.findUnique({ where: { id: parentId }, select: { taskId: true, parentId: true } })
  if (!parent || parent.taskId !== taskId) {
    throw new HttpError(404, 'The comment this replies to is not on this task. Nothing was changed.')
  }
  if (parent.parentId !== null) {
    throw new HttpError(400, 'A reply goes under the comment that starts the thread, not under another reply. Nothing was changed.')
  }
}

/** For someone who doesn't see the work: a topic closed to them answers as one that is not there, in the same words. */
export async function requireOpenTopic(taskId: string, parentId: string): Promise<void> {
  if (!(await isOpenTopic(taskId, parentId))) throw new HttpError(404, 'The comment this replies to is not on this task. Nothing was changed.')
}

async function isOpenTopic(taskId: string, commentId: string): Promise<boolean> {
  return (await prisma.taskComment.findFirst({ where: { id: commentId, taskId, ...OPEN_COMMENTS }, select: { id: true } })) !== null
}

// ── Task Comments ─────────────────────────────────────────────────────────────

export async function createTaskComment({
  taskId,
  authorType,
  agentId,
  userId,
  runId,
  content,
  parentId,
  savedFromConversation,
  open,
}: {
  taskId: string
  authorType: 'AGENT' | 'USER'
  agentId?: string
  userId?: string
  runId?: string
  content: string
  /** The top-level comment of the same task this one replies to. */
  parentId?: string
  /** Saved from the task's conversation (Save to the task). */
  savedFromConversation?: boolean
  /**
   * Whether someone who can't see the project's work may read it: only for what a person posts themselves, or an agent
   * posts for them. Left out, it is for those who see the work, as hq's own lines and an agent's are.
   */
  open?: boolean
}) {
  if (parentId) await requireReplyParent(taskId, parentId)
  const comment = await prisma.taskComment.create({
    data: { taskId, authorType, agentId: agentId ?? null, userId: userId ?? null, runId: runId ?? null, content, parentId: parentId ?? null, savedFromConversation: savedFromConversation ?? false, open: open ?? false },
    include: { agent: { select: { id: true, name: true, handle: true } } },
  })
  if (!RUN_MARKER.test(content)) {
    const actor = authorType === 'AGENT' ? (agentId ? { kind: 'agent' as const, agentId } : null) : (userId ? { kind: 'person' as const, userId } : null)
    await recordTaskActivity({ taskId, kind: 'COMMENTED', actor, detail: { commentId: comment.id, parentId: comment.parentId } })
  }

  // An open comment goes to whoever sees the tasks, without the run it came from; any other only to the work's room.
  // A reply is as closed as its topic, as it is read (`getTaskComments`).
  const toAll = comment.open && (!comment.parentId || await isOpenTopic(taskId, comment.parentId))
  const io = (globalThis as any).__wasp_io__
  io?.to(toAll ? `plan:${taskId}` : `task:${taskId}`).emit('taskCommentAdded', {
    id: comment.id,
    taskId: comment.taskId,
    authorType: comment.authorType,
    agentId: comment.agentId,
    agentName: comment.agent?.name ?? null,
    agentHandle: comment.agent?.handle ?? null,
    userId: comment.userId,
    runId: toAll ? null : comment.runId,
    parentId: comment.parentId,
    content: comment.content,
    createdAt: comment.createdAt,
  })

  return comment
}
