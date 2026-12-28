/**
 * Task State Service
 * ==================
 * Task comments. No auth, no HTTP. Re-exported from `projectService`. A task's
 * run state is the system's alone (TaskRunner, the status listener); closing a
 * task is a move into a done column (taskService.ts).
 */
import { Prisma } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import { personActor, recordTaskActivity } from './taskActivity'
import { NOTHING_CHANGED } from './membership'
import { commentRoom, isOpenToAll, isRunMarker, taskCommentChanged } from './taskCommentLive'
import { peopleToTell, tellMentioned } from './taskMentions'
import { OPEN_COMMENTS } from './taskWire'

const topicNotThere = () => new HttpError(404, `The comment this replies to is not on this task. ${NOTHING_CHANGED}`)

/** A reply's comment is a top-level comment of the same task: replies go one level deep. */
async function requireReplyParent(taskId: string, parentId: string): Promise<{ open: boolean }> {
  const parent = await prisma.taskComment.findUnique({ where: { id: parentId }, select: { taskId: true, parentId: true, open: true } })
  if (!parent || parent.taskId !== taskId) {
    throw topicNotThere()
  }
  if (parent.parentId !== null) {
    throw new HttpError(400, 'A reply goes under the comment that starts the thread, not under another reply. Nothing was changed.')
  }
  return parent
}

/** For someone who doesn't see the work: a topic closed to them answers as one that is not there, in the same words. */
export async function requireOpenTopic(taskId: string, parentId: string): Promise<void> {
  if ((await prisma.taskComment.count({ where: { id: parentId, taskId, ...OPEN_COMMENTS } })) === 0) throw topicNotThere()
}

// ── Task Comments ─────────────────────────────────────────────────────────────

export async function createTaskComment({
  taskId,
  authorType,
  agentId,
  userId,
  via,
  runId,
  content,
  parentId,
  open,
  mentions = [],
}: {
  taskId: string
  authorType: 'AGENT' | 'USER'
  agentId?: string
  userId?: string
  /** The name of the connection its writer wrote it through. */
  via?: string
  runId?: string
  content: string
  /** The top-level comment of the same task this one replies to. */
  parentId?: string
  /**
   * Whether someone who can't see the project's work may read it: only for what a person posts themselves, or an agent
   * posts for them. Left out, it is for those who see the work, as hq's own lines and an agent's are.
   */
  open?: boolean
  /** The people it names, already checked to be ones its writer may name (taskMentions.ts): told once it is kept. */
  mentions?: string[]
}) {
  const topic = parentId ? await requireReplyParent(taskId, parentId) : null
  const readers = await peopleToTell({ taskId, open: open ?? false, parentId: parentId ?? null, parent: topic }, mentions)
  const { comment, reopened, told } = await prisma.$transaction(async (tx) => {
    const comment = await tx.taskComment.create({
      data: {
        taskId, authorType, agentId: agentId ?? null, userId: userId ?? null, viaConnection: via ?? null, runId: runId ?? null, content, parentId: parentId ?? null,
        open: open ?? false, mentions: { create: mentions.map(id => ({ userId: id })) },
      },
      include: { agent: { select: { id: true, name: true, handle: true } }, parent: { select: { open: true } }, mentions: { select: { userId: true } } },
    })
    // A reply to a resolved topic reopens it (tasks.md T15).
    const { count } = parentId
      ? await tx.taskComment.updateMany({ where: { id: parentId, resolvedAt: { not: null } }, data: { resolvedAt: null, resolvedById: null } })
      : { count: 0 }
    return { comment, reopened: count > 0, told: userId ? await tellMentioned(comment, readers, userId, tx) : () => undefined }
  }).catch((err: unknown) => {
    // Its topic was removed as this was written.
    if (parentId && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') throw topicNotThere()
    throw err
  })
  told()
  if (!isRunMarker(content)) {
    const actor = authorType === 'AGENT' ? (agentId ? { kind: 'agent' as const, agentId } : null) : (userId ? personActor(userId, via) : null)
    await recordTaskActivity({ taskId, kind: 'COMMENTED', actor, detail: { commentId: comment.id, parentId: comment.parentId } })
  }

  const io = (globalThis as any).__wasp_io__
  io?.to(commentRoom(comment)).emit('taskCommentAdded', {
    id: comment.id,
    taskId: comment.taskId,
    authorType: comment.authorType,
    agentId: comment.agentId,
    agentName: comment.agent?.name ?? null,
    agentHandle: comment.agent?.handle ?? null,
    userId: comment.userId,
    // Whoever sees the tasks isn't told of the run it came from.
    runId: isOpenToAll(comment) ? null : comment.runId,
    parentId: comment.parentId,
    content: comment.content,
    createdAt: comment.createdAt,
  })
  // To the topic's own room: one who can't read this reply may read the topic it reopened.
  if (reopened && comment.parent) taskCommentChanged({ id: comment.parentId!, taskId, open: comment.parent.open, parentId: null, parent: null })

  return comment
}
