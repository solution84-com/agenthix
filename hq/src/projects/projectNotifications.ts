/**
 * The notifications about a project being deleted, other than those about its conversations' records
 * (conversations/placeErasure.ts): each one that names one of its tasks or the project itself by link, a mention in
 * one of its tasks' comments, and a routine of its failing. They go with it in the same step, so none is left naming
 * what is gone, and none can be read later as about another project given the same key.
 */
import type { Prisma } from '@prisma/client'
import { ROUTINE_FAILING_TYPE, TASK_MENTION_TYPE } from '../notifications/notificationKinds'
import { mentionSubject } from '../notifications/taskMention'

export async function projectNotificationErasure(tx: Prisma.TransactionClient, projectId: string): Promise<void> {
  const project = await tx.project.findUnique({ where: { id: projectId }, select: { key: true } })
  if (!project) return
  const [comments, routines] = await Promise.all([
    tx.taskComment.findMany({ where: { task: { projectId } }, select: { id: true } }),
    tx.routine.findMany({ where: { projectId }, select: { id: true } }),
  ])
  const { key } = project
  await tx.notification.deleteMany({
    where: {
      OR: [
        { actionUrl: { startsWith: `/tasks/${key}-` } },
        { actionUrl: `/projects/${key}` },
        ...['/', '?', '#'].map(after => ({ actionUrl: { startsWith: `/projects/${key}${after}` } })),
        ...(comments.length > 0 ? [{ type: TASK_MENTION_TYPE, subjectKey: { in: comments.map(c => mentionSubject(c.id)) } }] : []),
        ...(routines.length > 0 ? [{ type: ROUTINE_FAILING_TYPE, subjectKey: { in: routines.map(r => r.id) } }] : []),
      ],
    },
  })
}
