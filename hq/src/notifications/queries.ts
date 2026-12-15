import { type GetNotifications } from 'wasp/server/operations'
import { HttpError, prisma } from 'wasp/server'
import { visibleProjectsFilter } from '../projects/membership'
import { NEEDS_ACTION_TYPES, OPEN_STATUSES, TASK_MENTION_TYPE, latestPerTask, needsYou, type NotificationItem } from './notificationKinds'
import { describeNotification, firstRequest, type TaskOfNotification } from './notificationText'
import { readableNotifications } from './readable'
import { taskOfNotification } from './taskMention'
import { staleRequestIds } from './staleRequests'
import { isOrgAdmin } from '../projects/membership'
import { syncAdminNotices } from './adminNotices'
import { APPROVAL_COMMENT_PREFIX } from '../projects/taskArgs'
import { PERSON_SELECT, missingPerson, personSummary } from '../server/identity/personSummary'

/** How far back Earlier reaches; what needs the person, and being named where they have not seen it, is always listed in full. */
const EARLIER_LIMIT = 50

const APPROVAL_PREFIX = APPROVAL_COMMENT_PREFIX

/**
 * The caller's notifications that are not dismissed, newest first: every one
 * that needs them, then the latest of the rest and every unseen one that names them. One about a task carries the
 * task — its key, title and agent — and a tool request carries the first thing
 * it wants to run, so each can be shown in two lines. A task is listed once,
 * by its latest request. One whose subject they may no longer read is left out (`readable.ts`).
 */
export const getNotifications: GetNotifications<void, NotificationItem[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401)
  const me = context.user.id
  // What needs an admin about the workplace is worked out when it is read (adminNotices.ts).
  if (await isOrgAdmin(me)) await syncAdminNotices()
  const open = { type: { in: [...NEEDS_ACTION_TYPES] }, status: { in: [...OPEN_STATUSES] } }
  const unseenMention = { type: TASK_MENTION_TYPE, status: 'unread' }
  const [needing, unseen, latest] = await Promise.all([
    prisma.notification.findMany({ where: { userId: me, ...open }, orderBy: { createdAt: 'desc' } }),
    prisma.notification.findMany({ where: { userId: me, ...unseenMention } }),
    prisma.notification.findMany({
      where: { userId: me, status: { not: 'dismissed' }, NOT: [open, unseenMention] },
      orderBy: { createdAt: 'desc' },
      take: EARLIER_LIMIT,
    }),
  ])
  const earlier = [...unseen, ...latest].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  // One item per task, its latest request: the older ones are handled and no longer listed.
  const { kept: list, superseded } = latestPerTask(await readableNotifications([...needing, ...earlier], me))
  const answered = new Set(await staleRequestIds(list.filter(needsYou)))
  const stale = [...superseded.filter(needsYou).map(n => n.id), ...answered]
  if (stale.length > 0) {
    await prisma.notification.updateMany({ where: { id: { in: stale }, userId: me }, data: { status: 'handled' } })
  }
  for (const n of list) if (answered.has(n.id)) n.status = 'handled'
  const tasks = await tasksOf(list.map(taskOfNotification), me)
  const actors = await actorsOf(list.map(n => n.actorId))
  return list.map((n) => {
    const task = tasks.get(taskOfNotification(n) ?? '') ?? null
    const actor = n.actorId ? actors.get(n.actorId) ?? null : null
    return {
      id: n.id, type: n.type, title: n.title, body: n.body, actionLabel: n.actionLabel, actionUrl: n.actionUrl,
      status: n.status, createdAt: n.createdAt, dismissible: n.dismissible,
      ...describeNotification(n, task),
      ...(n.type === TASK_MENTION_TYPE && actor ? { detail: `${actor.name} named you in a comment` } : {}),
      actor,
    }
  })
}

/** The people the notifications name as their actors, by the one naming rule; none is stored by name. */
async function actorsOf(ids: (string | null)[]): Promise<Map<string, NonNullable<NotificationItem['actor']>>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))]
  if (wanted.length === 0) return new Map()
  const rows = await prisma.user.findMany({ where: { id: { in: wanted } }, select: PERSON_SELECT })
  const found = new Map(rows.map(r => [r.id, personSummary(r)]))
  return new Map(wanted.map(id => {
    const p = found.get(id) ?? missingPerson(id)
    return [id, { id, name: p.name, avatarUrl: p.avatarUrl }]
  }))
}

/**
 * The tasks the notifications name, with their pending tool requests. Each notification was already read through the
 * check of what it is about, so one about the work is here only for who sees it; a mention is for whoever sees the task.
 */
async function tasksOf(keys: (string | null)[], me: string): Promise<Map<string, TaskOfNotification>> {
  const wanted = [...new Set(keys.filter((k): k is string => !!k))].map((key) => {
    const [projectKey, number] = key.split('-')
    return { project: { key: projectKey }, number: Number(number) }
  })
  if (wanted.length === 0) return new Map()
  const rows = await prisma.task.findMany({
    where: { AND: [{ OR: wanted }, { project: visibleProjectsFilter(me) }] },
    select: {
      id: true, title: true, number: true, project: { select: { key: true } },
      assignedAgent: { select: { name: true, avatarUrl: true } },
    },
  })
  const requests = await prisma.taskComment.findMany({
    // hq writes the real request as the agent; a person's comment that starts the same way is no request.
    where: { taskId: { in: rows.map(r => r.id) }, authorType: 'AGENT', content: { startsWith: APPROVAL_PREFIX } },
    orderBy: { createdAt: 'desc' },
    select: { taskId: true, content: true },
  })
  const latestRequest = new Map<string, string>()
  for (const r of requests) if (!latestRequest.has(r.taskId)) latestRequest.set(r.taskId, r.content.slice(APPROVAL_PREFIX.length))

  return new Map(rows.map((t): [string, TaskOfNotification] => {
    const key = `${t.project.key}-${t.number}`
    return [key, { key, title: t.title, agent: t.assignedAgent, request: firstRequest(latestRequest.get(t.id)) }]
  }))
}
