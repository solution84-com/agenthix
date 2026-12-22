/**
 * A task's waiting notifications clear themselves (every screen reviewed spec
 * §6): when its run moves on, or anyone answers its tool request, the requests
 * and "needs you" notices it raised — for whoever they went to — are handled,
 * and move from Needs you to Earlier. Called where a task's new run is
 * dispatched, where a tool request is decided, and where a newer notice
 * replaces it. What a task's own state settles is `taskNotices.ts`.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'
import { Logger } from '../server/utils/logger'
import { notificationsChanged } from '../server/personEvents'
import { CONVERSATION_NOTIFICATION_TYPES, OPEN_STATUSES, TASK_NOTIFICATION_TYPES, taskActionUrl } from './notificationKinds'

const logger = new Logger('HandledNotifications')

/** The open notifications `where` selects are handled, and only the people they went to are told. */
export async function handleOpenNotifications(where: Prisma.NotificationWhereInput): Promise<void> {
  const open = await prisma.notification.findMany({
    where: { AND: [where, { status: { in: [...OPEN_STATUSES] } }] }, select: { id: true, userId: true },
  })
  if (open.length === 0) return
  await prisma.notification.updateMany({
    where: { id: { in: open.map(n => n.id) }, status: { in: [...OPEN_STATUSES] } },
    data: { status: 'handled' },
  })
  notificationsChanged(open.map(n => n.userId))
}

type TaskNoticeType = (typeof TASK_NOTIFICATION_TYPES)[number]

/** A task's open notices, for everyone they went to. `except` is one that stays. */
export function handleNoticesOfTask(taskKey: string, opts: { types?: readonly TaskNoticeType[]; except?: string } = {}): Promise<void> {
  return handleOpenNotifications({
    type: { in: [...(opts.types ?? TASK_NOTIFICATION_TYPES)] },
    actionUrl: taskActionUrl(taskKey),
    ...(opts.except ? { id: { not: opts.except } } : {}),
  })
}

/** Best effort: a failure is logged and never undoes the run or the answer. */
export async function markTaskNotificationsHandled(taskId: string, types?: readonly TaskNoticeType[]): Promise<void> {
  try {
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { number: true, project: { select: { key: true } } } })
    if (task) await handleNoticesOfTask(`${task.project.key}-${task.number}`, { types })
  } catch (err) {
    logger.error(`could not clear the waiting notifications of task ${taskId}`, err)
  }
}

/** A conversation's approval request was answered or stopped, or its work ended: its notification is handled, for whoever it went to. */
export async function markOperationNotificationsHandled(operationId: string): Promise<void> {
  try {
    await handleOpenNotifications({ type: CONVERSATION_NOTIFICATION_TYPES.approval, operationId })
  } catch (err) {
    logger.error(`could not clear the approval notifications of operation ${operationId}`, err)
  }
}
