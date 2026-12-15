/**
 * Naming someone in a comment with @ (tasks.md T14): who may be named, kept by id (records.md RM8), and telling them
 * once for each comment. The words stay as they were typed; the ids say who they mean.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { hideOtherVisitors } from '../demo/visitors'
import { TASK_MENTION_TYPE } from '../notifications/notificationKinds'
import { mentionSubject, mentionUrl } from '../notifications/taskMention'
import { ACTIVE_PERSON, peopleByIds } from '../server/identity/people'
import { notificationsChanged } from '../server/personEvents'
import { isProjectMember, NOTHING_CHANGED } from './membership'
import { seesTasks } from './taskAccess'
import { isOpenToAll } from './taskCommentLive'
import { OPEN_COMMENTS } from './taskWire'

export type MentionPerson = { userId: string; name: string; avatarUrl: string | null }

/**
 * The people added to the project, and whoever already wrote on the task and still sees it. For someone who doesn't see
 * the work, who wrote means who wrote what they can read: the name of anyone else would say that a closed comment is there.
 */
async function mentionable(taskId: string, me: string, seesWork: boolean): Promise<string[]> {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true, project: { select: { personalOwnerId: true } } } })
  // In a person's own project there is nobody else to name.
  if (!task || task.project.personalOwnerId !== null) return []
  const shown = { ...ACTIVE_PERSON, ...hideOtherVisitors(me) }
  const [members, wrote] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId: task.projectId, user: shown }, select: { userId: true } }),
    prisma.taskComment.findMany({
      where: { taskId, userId: { not: null }, ...(seesWork ? {} : OPEN_COMMENTS) }, distinct: ['userId'], select: { userId: true },
    }),
  ])
  const added = new Set(members.map(m => m.userId))
  const others = wrote.map(c => c.userId!).filter(id => !added.has(id))
  const here = await prisma.user.findMany({ where: { id: { in: others }, ...shown }, select: { id: true } })
  const seeing = await Promise.all(here.map(async p => ((await seesTasks(task.projectId, p.id)) ? p.id : null)))
  return [...added, ...seeing.filter(id => id !== null)].filter(id => id !== me)
}

export async function mentionPeople(taskId: string, me: string, seesWork: boolean): Promise<MentionPerson[]> {
  const people = await peopleByIds(await mentionable(taskId, me, seesWork))
  return [...people.values()].map(p => ({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl })).sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The ids a comment names, each someone `@` offers its writer, or whom it `already` named. Anyone else is refused in the
 * same words, whoever they are. Naming oneself names nobody.
 */
export async function requireMentions(taskId: string, me: string, seesWork: boolean, mentions: unknown, already: readonly string[] = []): Promise<string[]> {
  if (!Array.isArray(mentions) || !mentions.every(id => typeof id === 'string')) throw new HttpError(400, 'A comment names people by their ids')
  const ids = [...new Set(mentions as string[])].filter(id => id !== me)
  if (ids.length === 0) return []
  const may = new Set([...already, ...(await mentionable(taskId, me, seesWork))])
  if (!ids.every(id => may.has(id))) {
    throw new HttpError(400, `Someone named here can't be named on this task: choose from the people @ offers. ${NOTHING_CHANGED}`)
  }
  return ids
}

type Commented = { taskId: string; open: boolean; parentId: string | null; parent: { open: boolean } | null }

/** Of these people, those who can read the comment: the rest are never told of it. */
export async function peopleToTell(comment: Commented, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return []
  const { projectId } = await prisma.task.findUniqueOrThrow({ where: { id: comment.taskId }, select: { projectId: true } })
  const reads = isOpenToAll(comment) ? seesTasks : isProjectMember
  const may = await Promise.all(userIds.map(id => reads(projectId, id)))
  return userIds.filter((_, i) => may[i])
}

/**
 * Tells each of them they were named, once for a comment however often it is changed. It stores no word of the comment:
 * what it names is read again, through the reader's own standing, each time it is shown (notifications/readable.ts).
 * Answers what tells their screens, for after the change is kept.
 */
export async function tellMentioned(comment: { id: string; taskId: string }, userIds: string[], actorId: string, db: Prisma.TransactionClient): Promise<() => void> {
  if (userIds.length === 0) return () => undefined
  const subjectKey = mentionSubject(comment.id)
  const told = await db.notification.findMany({ where: { type: TASK_MENTION_TYPE, subjectKey, userId: { in: userIds } }, select: { userId: true } })
  const left = userIds.filter(id => !told.some(n => n.userId === id))
  if (left.length === 0) return () => undefined
  const { number, project } = await db.task.findUniqueOrThrow({ where: { id: comment.taskId }, select: { number: true, project: { select: { key: true } } } })
  await db.notification.createMany({ data: left.map(userId => ({
    userId, type: TASK_MENTION_TYPE, subjectKey, actorId, title: 'You were named in a comment', body: 'Someone named you in a comment',
    actionLabel: 'Open the comment', actionUrl: mentionUrl(`${project.key}-${number}`, comment.id),
  })) })
  return () => notificationsChanged(left)
}
