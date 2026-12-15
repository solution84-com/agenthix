/**
 * What is done with a comment on a task once it is written (tasks.md T14 to T16): changed and removed by who wrote it,
 * removed by one of the project's admins, its topic resolved and reopened by anyone who may comment.
 *
 * Each names the comment alone. One the person can't read, or on a task they can't see, answers as one that isn't
 * there, in the same words (access.md A3); so does a tool request hq keeps as a comment, which is nobody's words.
 */
import { HttpError, prisma } from 'wasp/server'
import type { TaskComment } from 'wasp/entities'
import { administersProject, NOTHING_CHANGED } from './membership'
import { TASK_MENTION_TYPE } from '../notifications/notificationKinds'
import { mentionSubject } from '../notifications/taskMention'
import { requireId } from './requireId'
import { requireCommentContent } from './taskArgs'
import { canSeeTask, requireMayComment, requireTaskReader, type Planner } from './taskAccess'
import { isOpenToAll, isRunMarker, taskCommentChanged } from './taskCommentLive'
import { mentionPeople, peopleToTell, requireMentions, tellMentioned, type MentionPerson } from './taskMentions'

type Ctx = { user?: { id: string } | null }
type CommentArgs = { commentId: string }
/** `mentions`: the people it names now, by id; left out, whoever it named before. */
export type EditTaskCommentArgs = CommentArgs & { content: string; mentions?: string[] }

type Found = { comment: TaskComment & { parent: { open: boolean } | null }; reader: Planner; me: string }

const notThere = () => new HttpError(404, `Comment not found. ${NOTHING_CHANGED}`)

async function commentFor({ commentId }: CommentArgs, context: Ctx): Promise<Found> {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(commentId, 'comment')
  const me = context.user.id
  const comment = await prisma.taskComment.findUnique({ where: { id: commentId }, include: { parent: { select: { open: true } } } })
  if (!comment || isRunMarker(comment.content) || !(await canSeeTask(comment.taskId, me))) throw notThere()
  if (!isOpenToAll(comment) && !(await requireTaskReader(comment.taskId, me)).seesWork) throw notThere()
  return { comment, reader: await requireMayComment(comment.taskId, me), me }
}

/**
 * Whether these are the person's own words: theirs, or an agent's written for them (adr-0234). A line hq wrote in their
 * name (a branch merged, who a task is done for) is closed and wasn't saved by them, and is a record.
 */
const wroteIt = (c: TaskComment, me: string): boolean => c.userId === me && (c.open || c.savedFromConversation)

export const editTaskComment = async (args: EditTaskCommentArgs, context: Ctx): Promise<{ ok: true }> => {
  const { comment, reader, me } = await commentFor(args, context)
  if (!wroteIt(comment, me)) throw new HttpError(403, `Only who wrote a comment can change it. ${NOTHING_CHANGED}`)
  const content = requireCommentContent(args.content)
  if (!content.trim()) throw new HttpError(400, `A comment can't be empty. ${NOTHING_CHANGED}`)

  const namedBefore = async (db: Pick<typeof prisma, 'commentMention'>) =>
    (await db.commentMention.findMany({ where: { commentId: comment.id }, select: { userId: true } })).map(m => m.userId)
  const asked = args.mentions === undefined ? null : await requireMentions(comment.taskId, me, reader.seesWork, args.mentions, await namedBefore(prisma))
  const mayRead = await peopleToTell(comment, asked ?? [])
  const told = await prisma.$transaction(async (tx) => {
    // One change of a comment at a time, so each sees who the one before it named.
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "TaskComment" WHERE id = ${comment.id} FOR UPDATE`
    if (!row) throw notThere()
    await tx.taskComment.update({ where: { id: comment.id }, data: { content, editedAt: new Date() } })
    if (!asked) return () => undefined
    const before = await namedBefore(tx)
    await tx.commentMention.deleteMany({ where: { commentId: comment.id, userId: { notIn: asked } } })
    const added = asked.filter(id => !before.includes(id))
    await tx.commentMention.createMany({ data: added.map(userId => ({ commentId: comment.id, userId })) })
    return tellMentioned(comment, added.filter(id => mayRead.includes(id)), me, tx)
  })
  told()
  taskCommentChanged(comment)
  return { ok: true }
}

export const removeTaskComment = async (args: CommentArgs, context: Ctx): Promise<{ ok: true }> => {
  const { comment, reader, me } = await commentFor(args, context)
  if (!wroteIt(comment, me) && !(await administersProject(reader.projectId, me))) {
    throw new HttpError(403, `Only who wrote a comment, or one of the project's admins, can remove it. ${NOTHING_CHANGED}`)
  }
  await prisma.$transaction(async (tx) => {
    // A reply being written holds its topic's row, so one is never lost with the topic: it is counted here, or refused there.
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "TaskComment" WHERE id = ${comment.id} FOR UPDATE`
    if (!row) throw notThere()
    const [replies, shown] = await Promise.all([
      tx.taskComment.count({ where: { parentId: comment.id } }), tx.taskComment.count({ where: { parentId: comment.id, ...(reader.seesWork ? {} : { open: true }) } }),
    ])
    if (shown > 0) throw new HttpError(409, `This comment has replies, so it can't be removed. ${NOTHING_CHANGED}`)
    if (replies === 0) await tx.taskComment.delete({ where: { id: comment.id } })
    else {
      // Its replies are all ones this person can't read, so they aren't told of them: their words go, and what is left of
      // the topic is the members', as its replies are.
      await tx.taskComment.update({ where: { id: comment.id }, data: { content: '', open: false } })
      await tx.commentMention.deleteMany({ where: { commentId: comment.id } })
    }
    await tx.notification.deleteMany({ where: { type: TASK_MENTION_TYPE, subjectKey: mentionSubject(comment.id) } })
  })
  taskCommentChanged(comment)
  return { ok: true }
}

async function settle(args: CommentArgs, context: Ctx, resolved: boolean): Promise<{ ok: true }> {
  const { comment, me } = await commentFor(args, context)
  if (comment.parentId !== null) throw new HttpError(400, `A topic is resolved by its first comment, not by a reply. ${NOTHING_CHANGED}`)
  // Already so: who resolved it first, and when, stays.
  const { count } = await prisma.taskComment.updateMany({
    where: { id: comment.id, resolvedAt: resolved ? null : { not: null } },
    data: resolved ? { resolvedAt: new Date(), resolvedById: me } : { resolvedAt: null, resolvedById: null },
  })
  if (count > 0) taskCommentChanged(comment)
  return { ok: true }
}

export const resolveTaskTopic = (args: CommentArgs, context: Ctx): Promise<{ ok: true }> => settle(args, context, true)
export const reopenTaskTopic = (args: CommentArgs, context: Ctx): Promise<{ ok: true }> => settle(args, context, false)

/** Who `@` offers on a task: never the person themselves. */
export const getTaskMentionPeople = async ({ taskId }: { taskId: string }, context: Ctx): Promise<MentionPerson[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const { seesWork } = await requireTaskReader(taskId, context.user.id)
  return mentionPeople(taskId, context.user.id, seesWork)
}
