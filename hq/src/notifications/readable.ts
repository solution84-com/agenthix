/**
 * Which stored notifications a person may still read (access.md A9). One is written with the words of what it is
 * about: a task's title, an agent's request, the reason a run stopped. So it is read through the check of what it
 * names, each time it is listed or counted. Someone who loses a project's work loses the text with it, and has it
 * again if they are given the work back; nothing is deleted.
 *
 * What it names is known by its link, its conversation or, for a request to add an agent, its subject. One that names
 * no project, such as a site's or the organisation's, is for whoever it was sent to.
 */
import type { Notification, Prisma } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import { entitledProjectsFilter, visibleProjectsFilter } from '../projects/membership'
import { maySeeRecord } from '../conversations/members/reading'
import { requireConversationReader } from '../conversations/readingRule'
import { cardLine } from '../conversations/coordinator/notify'
import { toMessageView } from '../conversations/store/messages'
import { readableMentions } from './taskMention'
import { seenBy } from '../questions/access'
import { mayAnswerJoinRequest } from '../conversations/wayIn/joinRequest'
import {
  AGENT_JOIN_REQUEST_TYPE, PROJECT_HANDED_ON_TYPE, PROJECT_MOVED_TYPE, PROJECT_TAKEN_OVER_TYPE, QUESTION_NOTIFICATION, TASK_MENTION_TYPE, taskKeyOf,
} from './notificationKinds'

/** The columns a notification's check reads. */
export const READABLE_SELECT = { type: true, body: true, actionUrl: true, subjectKey: true, conversationId: true } as const
type Row = Pick<Notification, keyof typeof READABLE_SELECT>

/** Fixed words that name a project and nothing of its work: for whoever may know of the project. */
const NAMES_ONLY_THE_PROJECT: readonly string[] = [PROJECT_TAKEN_OVER_TYPE, PROJECT_HANDED_ON_TYPE, PROJECT_MOVED_TYPE]

const projectKeyOf = (url: string | null) => taskKeyOf(url)?.split('-')[0] ?? url?.match(/^\/projects\/([A-Z]{2,6})(?:[/?#]|$)/)?.[1] ?? null
const routineIdOf = (url: string | null) => url?.match(/^\/routines\/([^/?#]+)/)?.[1] ?? null
const workspaceIdOf = (url: string | null) => {
  const id = url?.match(/^\/workspaces\/([^/?#]+)/)?.[1]
  return id ? decodeURIComponent(id) : null
}

const named = <T>(rows: readonly Row[], of: (url: string | null) => T | null): T[] =>
  [...new Set(rows.map(n => of(n.actionUrl)).filter((v): v is T & {} => v !== null))]

export async function readableNotifications<T extends Row>(rows: T[], me: string): Promise<T[]> {
  if (rows.length === 0) return rows
  const keys = named(rows, projectKeyOf)
  const [worked, known, routines, workspaces, mentions, questions] = await Promise.all([
    keysOf(keys, entitledProjectsFilter(me)),
    keysOf(keys, visibleProjectsFilter(me)),
    readableRoutines(named(rows, routineIdOf), me),
    readableWorkspaces(named(rows, workspaceIdOf), me),
    readableMentions(rows.filter(n => n.type === TASK_MENTION_TYPE).map(n => n.subjectKey), me),
    readableQuestions(rows.filter(n => n.type === QUESTION_NOTIFICATION).flatMap(n => n.subjectKey ?? []), me),
  ])
  const may = await Promise.all(rows.map(async n => {
    if (n.type === AGENT_JOIN_REQUEST_TYPE) return mayAnswerJoinRequest(n.subjectKey, me)
    // Of a task's comments, which whoever sees the tasks reads.
    if (n.type === TASK_MENTION_TYPE) return n.subjectKey !== null && mentions.has(n.subjectKey)
    // Its title is the question's own words, which name a project's work.
    if (n.type === QUESTION_NOTIFICATION) return n.subjectKey !== null && questions.has(n.subjectKey)
    // A conversation is its own people's, wherever it is homed: its link names the home, which they need not be in.
    if (n.conversationId !== null) return mayReadCard({ ...n, conversationId: n.conversationId }, me)
    const key = projectKeyOf(n.actionUrl)
    if (key !== null && !(NAMES_ONLY_THE_PROJECT.includes(n.type) ? known : worked).has(key)) return false
    const routine = routineIdOf(n.actionUrl)
    if (routine !== null && !routines.has(routine)) return false
    const workspace = workspaceIdOf(n.actionUrl)
    return workspace === null || workspaces.has(workspace)
  }))
  return rows.filter((_, i) => may[i])
}

async function keysOf(keys: string[], where: Prisma.ProjectWhereInput): Promise<Set<string>> {
  if (keys.length === 0) return new Set()
  const rows = await prisma.project.findMany({ where: { AND: [{ key: { in: keys } }, where] }, select: { key: true } })
  return new Set(rows.map(r => r.key))
}

async function readableQuestions(ids: string[], me: string): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const rows = await prisma.question.findMany({ where: { AND: [{ id: { in: ids } }, seenBy(me)] }, select: { id: true } })
  return new Set(rows.map(r => r.id))
}

async function readableRoutines(ids: string[], me: string): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const rows = await prisma.routine.findMany({ where: { id: { in: ids }, project: entitledProjectsFilter(me) }, select: { id: true } })
  return new Set(rows.map(r => r.id))
}

/** A live preview's notice opens its workspace: one of a project whose work they read, or their own. */
async function readableWorkspaces(ids: string[], me: string): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const rows = await prisma.livePreview.findMany({
    where: { workspaceId: { in: ids } }, distinct: ['workspaceId'], select: { workspaceId: true, projectId: true, ownerType: true, ownerId: true },
  })
  const projectIds = [...new Set(rows.map(r => r.projectId).filter((id): id is string => id !== null))]
  const projects = new Set((await prisma.project.findMany({
    where: { AND: [{ id: { in: projectIds } }, entitledProjectsFilter(me)] }, select: { id: true },
  })).map(p => p.id))
  return new Set(rows
    .filter(r => (r.projectId ? projects.has(r.projectId) : r.ownerType === 'user' && r.ownerId === me))
    .map(r => r.workspaceId))
}

/**
 * A conversation's notification carries a card's own line, or the first line of the reply that took it
 * (`conversations/coordinator/notify.ts`): it is read by who may read the conversation and see what the line is from.
 */
async function mayReadCard({ conversationId, subjectKey, body }: { conversationId: string; subjectKey: string | null; body: string }, me: string): Promise<boolean> {
  if (!subjectKey?.startsWith('card:') || !(await readsConversation(conversationId, me))) return false
  const card = await prisma.conversationMessage.findFirst({ where: { id: subjectKey.slice('card:'.length), conversationId } })
  if (!card || !(await maySeeRecord(conversationId, card, me))) return false
  const view = toMessageView(card)
  if ((view.kind === 'RESULT' || view.kind === 'APPROVAL_REQUEST') && body === cardLine(view)) return true
  const replies = card.turnId === null ? [] : await prisma.conversationMessage.findMany({
    where: { conversationId, turnId: card.turnId, role: 'AGENT', kind: 'TEXT' }, select: { sourcePlaces: true, channelId: true },
  })
  for (const reply of replies) if (!(await maySeeRecord(conversationId, reply, me))) return false
  return true
}

async function readsConversation(conversationId: string, me: string): Promise<boolean> {
  try {
    await requireConversationReader(conversationId, me)
    return true
  } catch (err) {
    if (err instanceof HttpError) return false
    throw err
  }
}
