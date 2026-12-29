/** The one notice of a question: raised when it is asked, handled when it is settled, back when that is undone (N5). */
import { prisma } from 'wasp/server'
import { Logger } from '../server/utils/logger'
import { clearPersistentNotification, raisePersistentNotification } from '../notifications/persistent'
import { ITS_PROJECT_IS_CLOSED, OPEN_STATUSES, QUESTION_NOTIFICATION, questionUrl } from '../notifications/notificationKinds'

export const raiseQuestionNotice = (q: { id: string; title: string; forUserId: string }) =>
  raisePersistentNotification([q.forUserId], {
    type: QUESTION_NOTIFICATION, subjectKey: q.id, title: q.title, body: 'Needs your answer', actionLabel: 'Answer', actionUrl: questionUrl(q.id),
  })

export const clearQuestionNotice = (id: string) => clearPersistentNotification(QUESTION_NOTIFICATION, id)

/** Of questions settled with something larger, which stands whether or not the bell follows. */
export async function clearQuestionNotices(ids: readonly string[]): Promise<void> {
  for (const id of ids) await clearQuestionNotice(id).catch(err => new Logger('Questions').error(`could not clear the notice of question ${id}`, err))
}

/** Nothing in a closed project is answered: its open questions leave Needs you, saying why, and come back when it is reopened. */
export async function projectQuestionNotices(projectId: string, now: 'closed' | 'open'): Promise<void> {
  const open = await prisma.question.findMany({ where: { projectId, state: 'OPEN' }, select: { id: true, title: true, forUserId: true } })
  for (const q of open) {
    if (now === 'open') { await raiseQuestionNotice(q); continue }
    await prisma.notification.updateMany({ where: { type: QUESTION_NOTIFICATION, subjectKey: q.id, status: { in: [...OPEN_STATUSES] } }, data: { body: ITS_PROJECT_IS_CLOSED } })
    await clearQuestionNotice(q.id)
  }
}
