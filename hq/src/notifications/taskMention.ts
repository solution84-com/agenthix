/**
 * A notification that someone was named in a task's comment (tasks.md T14): which comment, the link that opens its topic,
 * and who may still read it. It is of the task's plan, not of the project's work, so it is read by its own check: they
 * see the task, the comment is still there and still names them, and it is one they can read.
 */
import { prisma } from 'wasp/server'
import { entitledProjectsFilter, visibleProjectsFilter } from '../projects/membership'
import { isOpenToAll } from '../projects/taskCommentLive'
import { taskActionUrl, taskKeyOf } from './notificationKinds'

export const TASK_MENTION_TYPE = 'task_mention'

const SUBJECT = 'task-comment:'
export const mentionSubject = (commentId: string): string => `${SUBJECT}${commentId}`
const commentOf = (subjectKey: string | null): string | null => (subjectKey?.startsWith(SUBJECT) ? subjectKey.slice(SUBJECT.length) : null)

export const mentionUrl = (taskKey: string, commentId: string): string => `${taskActionUrl(taskKey)}?tab=comments&comment=${commentId}`

/** The task a notification is about, a mention's included. */
export const taskOfNotification = (n: { type: string; actionUrl: string | null }): string | null =>
  taskKeyOf(n.type === TASK_MENTION_TYPE ? n.actionUrl?.split('?')[0] : n.actionUrl)

/** Of these mentions' subjects, those whose comment the person may still read. */
export async function readableMentions(subjectKeys: readonly (string | null)[], me: string): Promise<Set<string>> {
  const ids = [...new Set(subjectKeys.map(commentOf).filter(id => id !== null))]
  if (ids.length === 0) return new Set()
  const comments = await prisma.taskComment.findMany({
    where: { id: { in: ids }, mentions: { some: { userId: me } }, task: { project: visibleProjectsFilter(me) } },
    select: { id: true, open: true, parentId: true, parent: { select: { open: true } }, task: { select: { projectId: true } } },
  })
  const closed = comments.filter(c => !isOpenToAll(c)).map(c => c.task.projectId)
  const worked = new Set(closed.length === 0 ? [] : (await prisma.project.findMany({
    where: { AND: [{ id: { in: closed } }, entitledProjectsFilter(me)] }, select: { id: true },
  })).map(p => p.id))
  return new Set(comments.filter(c => isOpenToAll(c) || worked.has(c.task.projectId)).map(c => mentionSubject(c.id)))
}
