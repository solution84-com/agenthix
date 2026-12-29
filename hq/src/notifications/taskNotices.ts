/**
 * A task's notices ("Approval needed on WEB-7", "WEB-7 needs you") follow the task: once its run moves on, is dismissed,
 * stopped or ends, or the task or its session is gone, the notices that waited on it are handled, for everyone they went
 * to. Called after every write of a task's run state (`projects/boardNotify.ts`), so reading the list never has to.
 *
 * Only what hq's own rows say is decided here. Whether a request on a task that is still blocked was answered is the
 * site's to say, and each path that answers one clears it itself (`handled.ts`); the read checks again
 * (`staleRequests.ts`).
 */
import type { Prisma, TaskRunState } from '@prisma/client'
import { prisma } from 'wasp/server'
import { SETTER_LEFT_REASON } from '../agents/taskExecutionReasons'
import { Logger } from '../server/utils/logger'
import { PROPOSAL_WAITING } from '../library/systemTemplates'
import { handleNoticesOfTask, handleOpenNotifications } from './handled'
import { clearPersistentNotification } from './persistent'
import { syncAdminNotices } from './adminNotices'
import { ORG_NOTIFICATION_TYPES, OPEN_STATUSES, SESSION_REQUEST_SUBJECT, TASK_NOTIFICATION_TYPES, taskActionUrl, taskKeyOf } from './notificationKinds'

const logger = new Logger('TaskNotices')

type TaskRow = { runState: TaskRunState; runStateReason: string | null; doneAt: Date | null; archived: boolean; scheduleNextDueAt: Date | null; session: { id: string } | null }
/** What `taskNoticeIsOver` needs of a task, its session aside. */
export const NOTICE_FACTS = { runState: true, runStateReason: true, doneAt: true, archived: true, scheduleNextDueAt: true } as const

/** Whether hq's own rows already say this notice waits no more; null is a task that no longer exists. */
export function taskNoticeIsOver({ type, subjectKey }: { type: string; subjectKey: string | null }, task: TaskRow | null): boolean {
  if (type === 'task_waiting') {
    // A start that was not made leaves the task as it was, with its reason, until someone runs it, plans it anew or is done with it.
    const notStarted = task?.runState === 'RUN_NONE' && task.runStateReason === SETTER_LEFT_REASON && !task.doneAt && !task.archived && !task.scheduleNextDueAt
    return !notStarted && task?.runState !== 'RUN_BLOCKED' && task?.runState !== 'RUN_FAILED'
  }
  // A task that is not blocked was dismissed, run again or settled otherwise: its request was replaced.
  if (type === 'tool_approval') return !task?.session || (task.runState !== 'RUN_BLOCKED' && subjectKey !== SESSION_REQUEST_SUBJECT)
  return false
}

const OPEN_TASK_NOTICES = { type: { in: [...TASK_NOTIFICATION_TYPES] }, status: { in: [...OPEN_STATUSES] } }

/** The tasks the keys name, by key. */
export async function tasksByKey<S extends Prisma.TaskSelect>(keys: string[], select: S) {
  if (keys.length === 0) return new Map<string, Prisma.TaskGetPayload<{ select: S }>>()
  const rows = await prisma.task.findMany({
    where: { OR: keys.map((key) => { const [project, number] = key.split('-'); return { project: { key: project }, number: Number(number) } }) },
    select: { ...select, number: true, project: { select: { key: true } } },
  }) as unknown as Array<Prisma.TaskGetPayload<{ select: S }> & { number: number; project: { key: string } }>
  return new Map(rows.map(t => [`${t.project.key}-${t.number}`, t as Prisma.TaskGetPayload<{ select: S }>]))
}

async function settleOpen(where: Prisma.NotificationWhereInput): Promise<void> {
  const open = await prisma.notification.findMany({ where: { AND: [OPEN_TASK_NOTICES, where] }, select: { id: true, type: true, actionUrl: true, subjectKey: true } })
  if (open.length === 0) return
  const keys = [...new Set(open.map(n => taskKeyOf(n.actionUrl)).filter((k): k is string => !!k))]
  const tasks = await tasksByKey(keys, { ...NOTICE_FACTS, session: { select: { id: true } } })
  const over = open.filter(n => taskNoticeIsOver(n, tasks.get(taskKeyOf(n.actionUrl) ?? '') ?? null))
  await handleOpenNotifications({ id: { in: over.map(n => n.id) } })
}

/** A team proposal is a task too: one that arrived in review, or left it, changes what the admins are told. */
async function settleProposals(where: Prisma.TaskWhereInput): Promise<void> {
  const [waiting, told] = await Promise.all([
    prisma.task.count({ where: { AND: [where, PROPOSAL_WAITING] } }),
    prisma.notification.count({ where: { type: ORG_NOTIFICATION_TYPES.teamProposed, status: { in: [...OPEN_STATUSES] } } }),
  ])
  if (waiting + told > 0) await syncAdminNotices()
}

/** Best effort, as every notice is: a failure is logged and never undoes the write it follows. */
async function safely(what: string, work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch (err) {
    logger.error(`could not settle the notices of ${what}`, err)
  }
}

/** After these tasks' run state, column or session changed. */
export function settleTaskNotices(taskIds: string[]): Promise<void> {
  return safely('changed tasks', async () => {
    if (taskIds.length === 0) return
    const tasks = await prisma.task.findMany({ where: { id: { in: taskIds } }, select: { number: true, project: { select: { key: true } } } })
    if (tasks.length > 0) await settleOpen({ actionUrl: { in: tasks.map(t => taskActionUrl(`${t.project.key}-${t.number}`)) } })
    await settleProposals({ id: { in: taskIds } })
  })
}

/** After any of these projects' tasks changed, where the caller does not say which. */
export function settleProjectTaskNotices(projectIds: string[]): Promise<void> {
  return safely('a project\'s changed tasks', async () => {
    if (projectIds.length === 0) return
    const projects = await prisma.project.findMany({ where: { id: { in: projectIds } }, select: { key: true } })
    if (projects.length > 0) await settleOpen({ OR: projects.map(p => ({ actionUrl: { startsWith: taskActionUrl(`${p.key}-`) } })) })
    await settleProposals({ projectId: { in: projectIds } })
  })
}

/** The task is gone, and its key can no longer be read from it: nothing that waited on it can be answered. */
export function deletedTaskNotices(taskId: string, taskKey: string): Promise<void> {
  return safely(`deleted task ${taskKey}`, async () => {
    await handleNoticesOfTask(taskKey)
    await clearPersistentNotification(ORG_NOTIFICATION_TYPES.teamProposed, `proposal:${taskId}`)
  })
}

/** Every open one: at hq's start and on each sweep, for what was left open by a stop between a write and its notice. */
export function settleAllTaskNotices(): Promise<void> {
  return safely('every task', () => settleOpen({}))
}
