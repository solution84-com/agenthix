/**
 * The chat's bar and its Conversations list (design pass, the chat panel): every conversation the signed-in person
 * can open — every conversation they are a member of, in a person's space or a project — newest first, each with what
 * is going on in it, and the totals the bar's badge shows. Archived ones are left out, and what each row says is only
 * of what the person may see (the one rule, members/reading.ts). A task's thread is the task's and is not listed here. The Chat page's search is over the title, the agent, the place and the last line, which are
 * already in the rows: message bodies are sealed, and a search does not open them in bulk.
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import type { ConversationInbox, InboxConversation } from '../../shared/conversations/inbox'
import { inboxTotals } from '../../shared/conversations/inbox'
import { OUTSTANDING_OPERATION_STATES } from '../../shared/conversations/work'
import { AGENT_SELECT, CONVERSATION_LIST_LIMIT } from '../conversationQueries'
import { toAgentView } from '../primaryAgent'
import { openJson } from '../sealing'
import { UNREAD_KINDS } from '../taskThread/unread'
import { inboxConversationOf, inboxStatusWhere, type InboxFacts, type InboxSource } from './inboxRows'
import { viewerFilter, visibleSql } from '../members/reading'
import { READ_THROUGH_SQL, newestShownAt } from '../readMarks'
import { timelineSeq } from '../store/timeline'
import { lastLineWho, rowMembersOf, workedInOf } from './rowPeople'

type Ctx = { user?: { id: string } | null }

/** `archived` asks for the archived ones instead (the Chat page's filter), in the same scope. */
export type ConversationInboxArgs = { archived?: boolean } | undefined

export const getConversationInbox = async (args: ConversationInboxArgs, context: Ctx): Promise<ConversationInbox> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  // The person's conversations are those they are a member of, whatever their home.
  const conversations = await listedFor({ members: { some: { personId: userId } }, home: { in: ['PERSON', 'PROJECT'] }, ...inboxStatusWhere(args?.archived === true) }, userId)
  return { conversations, ...inboxTotals(conversations) }
}

/**
 * The rows of the conversations `where` selects, as this person sees each, in the order they were last written to; every fact on a row
 * only of what they may see. The caller's `where` must hold only conversations the person is a member of.
 */
export async function listedFor(where: Prisma.ConversationWhereInput, userId: string): Promise<InboxConversation[]> {
  const rows = await prisma.conversation.findMany({
    where,
    select: {
      id: true, home: true, projectId: true, status: true, closedReason: true, title: true, lastSeq: true, lastMessageAt: true, createdAt: true,
      activeTurnId: true, agentId: true, agent: AGENT_SELECT,
    },
    orderBy: { lastMessageAt: 'desc' },
    take: CONVERSATION_LIST_LIMIT,
  })
  const projectIds = [...new Set(rows.map((r) => r.projectId).filter((id): id is string => id !== null))]
  const projects = await prisma.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, key: true, name: true, personalSpace: true } })
  const projectOf = new Map(projects.map((p) => [p.id, p]))
  // A row moves, and is marked read, by the newest record this person may read in it.
  const newest = await newestShownAt(rows.map((r) => r.id), userId)
  const leads = rows.map(r => ({ id: r.id, leadId: r.agentId, createdAt: r.createdAt }))
  const sources: InboxSource[] = rows
    .map(({ createdAt, agentId: _lead, ...r }) => ({
      ...r,
      lastMessageAt: newest.get(r.id) ?? createdAt, lastSeq: newest.has(r.id) ? timelineSeq(newest.get(r.id)!) : 0,
      agent: r.agent ? toAgentView(r.agent) : null, project: r.projectId ? projectOf.get(r.projectId) ?? null : null,
    }))
  const [facts, members, workedIn] = await Promise.all([
    factsOf(sources.map((s) => s.id), userId, new Map(leads.map(l => [l.id, l.leadId]))),
    rowMembersOf(leads, userId),
    workedInOf(sources.map((s) => s.id), userId),
  ])
  return sources.map((s) => inboxConversationOf(s, {
    ...(facts.get(s.id) ?? NO_FACTS), members: members.get(s.id), workedIn: workedIn.get(s.id) ?? [],
  }))
}

const NO_FACTS: InboxFacts = { unread: 0, needsYou: 0, otherLiveWork: false, lastText: null }

/** Unread counts, waiting requests, live work and the last line, for every listed conversation in four reads. */
async function factsOf(ids: string[], userId: string, leadOf: ReadonlyMap<string, string | null>): Promise<Map<string, InboxFacts>> {
  const out = new Map<string, InboxFacts>()
  if (ids.length === 0) return out
  const fact = (id: string) => {
    let f = out.get(id)
    if (!f) { f = { ...NO_FACTS }; out.set(id, f) }
    return f
  }
  const inIds = Prisma.join(ids)
  // The one rule (members/reading.ts): a count, a waiting request and a last line are only of what this person may see.
  const [visible, shown] = await Promise.all([visibleSql('m', userId), viewerFilter(ids, userId)])
  const [unread, work, last] = await Promise.all([
    // What someone else said or what came back since the person's last read (as a task's thread counts it).
    prisma.$queryRaw<{ conversationId: string; unread: number }[]>`
      SELECT m."conversationId", COUNT(*)::int AS unread
      FROM "ConversationMessage" m
      LEFT JOIN "ConversationReader" r ON r."conversationId" = m."conversationId" AND r."userId" = ${userId}
      WHERE m."conversationId" IN (${inIds})
        AND m."createdAt" > ${READ_THROUGH_SQL}
        AND m.kind::text IN (${Prisma.join(UNREAD_KINDS)})
        AND (m."authorId" IS NULL OR m."authorId" <> ${userId})
        ${visible}
      GROUP BY m."conversationId"`,
    prisma.operation.groupBy({
      by: ['conversationId', 'state'],
      where: { conversationId: { in: ids }, state: { in: [...OUTSTANDING_OPERATION_STATES] }, ...shown.where() },
      _count: { _all: true },
    }),
    // The newest message written by the person or the agent, one per conversation.
    prisma.$queryRaw<{ conversationId: string; role: string; body: string; authorId: string | null; agentId: string | null }[]>`
      SELECT DISTINCT ON (m."conversationId") m."conversationId", m.role::text AS role, m.body, m."authorId", m."agentId"
      FROM "ConversationMessage" m
      WHERE m."conversationId" IN (${inIds}) AND m.kind::text = 'TEXT' AND m.withdrawn = false
        ${visible}
      ORDER BY m."conversationId", m."createdAt" DESC, m.seq DESC`,
  ])
  for (const u of unread) fact(u.conversationId).unread = u.unread
  for (const w of work) {
    if (w.state === 'WAITING_FOR_APPROVAL') fact(w.conversationId).needsYou += w._count._all
    else fact(w.conversationId).otherLiveWork = true
  }
  const who = await lastLineWho(last, leadOf)
  for (const l of last) {
    const text = textOf(l.body)
    if (text) fact(l.conversationId).lastText = { byPerson: l.role === 'PERSON', text, who: who.get(l.conversationId) ?? null }
  }
  return out
}

function textOf(sealed: string): string | null {
  try {
    const body = openJson<{ text?: unknown }>(sealed)
    return typeof body?.text === 'string' ? body.text : null
  } catch {
    return null
  }
}
