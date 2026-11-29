/**
 * Every conversation that worked in a project (collaboration, *Screens*: the chat's right nav and the Conversations
 * tab), for one person: each conversation they are in that is homed there, or that holds a record they may see now
 * whose source places include the project. A conversation that worked in two projects is listed under both. Only
 * someone who can access the project is answered, and a record they may not see never lists a conversation, so the
 * list says nothing of a place's channel they cannot read. Rows are the conversations list's (inbox/), so the title,
 * counts and last line are only of what they may see.
 *
 * The home counts on its own: plain talk carries no source place, so a conversation started in a project and not yet
 * worked in is still found there.
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import type { GetProjectConversationsArgs, ProjectConversationExtra, ProjectConversationsFilter } from '@agenthix/core'
import { newestFirst, type InboxConversation } from '../../shared/conversations/inbox'
import { requireProjectVisible } from '../../projects/resourceEntitlement'
import { projectPlace } from '../sourcePlaces'
import { visibleSql } from '../members/reading'
import { inboxStatusWhere } from './inboxRows'
import { listedFor } from './getConversationInbox'
import { agentConversationIdsFor } from '../agentConversations/listing'

type Ctx = { user?: { id: string } | null }

function filterOf(value: unknown): ProjectConversationsFilter {
  if (value === undefined || value === 'mine') return 'mine'
  if (value === 'all') return 'all'
  throw new HttpError(400, 'List your conversations (mine) or all of them (all). Nothing was changed.')
}

/**
 * The conversations this person is in that hold a record they may see sourced from `place`. Each table that carries
 * places is asked (members/reading.ts `placesUsedIn` names them): a record with several places needs all of them.
 */
export async function workedInFor(place: string, userId: string): Promise<string[]> {
  const mine = Prisma.sql`SELECT "conversationId" FROM "ConversationMember" WHERE "personId" = ${userId}`
  const [m, o, s, a] = await Promise.all(['m', 'o', 's', 'a'].map(alias => visibleSql(alias, userId)))
  const rows = await prisma.$queryRaw<{ conversationId: string }[]>`
    SELECT m."conversationId" FROM "ConversationMessage" m
      WHERE m."conversationId" IN (${mine}) AND ${place} = ANY(m."sourcePlaces") ${m}
    UNION SELECT o."conversationId" FROM "Operation" o
      WHERE o."conversationId" IN (${mine}) AND ${place} = ANY(o."sourcePlaces") ${o}
    UNION SELECT s."conversationId" FROM "ConversationSegment" s
      WHERE s."conversationId" IN (${mine}) AND ${place} = ANY(s."sourcePlaces") ${s}
    UNION SELECT a."conversationId" FROM "ConversationArtefact" a
      WHERE a."conversationId" IN (${mine}) AND a."deletedAt" IS NULL AND ${place} = ANY(a."sourcePlaces") ${a}
    UNION SELECT t."conversationId" FROM "ConversationAttachment" t
      WHERE t."conversationId" IN (${mine}) AND t."deletedAt" IS NULL AND t."sourcePlace" = ${place}`
  return rows.map(r => r.conversationId)
}

export type ProjectConversationRow = InboxConversation & ProjectConversationExtra

export const getProjectConversations = async (args: GetProjectConversationsArgs, context: Ctx): Promise<ProjectConversationRow[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const projectId = args?.projectId
  if (typeof projectId !== 'string' || projectId === '' || projectId.length > 100) throw new HttpError(400, 'Name the project')
  const filter = filterOf(args.filter)
  // Only someone who can access the project is told anything of what worked in it.
  await requireProjectVisible(projectId, userId)
  const workedIn = await workedInFor(projectPlace(projectId), userId)
  const rows = await listedFor({
    members: { some: { personId: userId } },
    home: { in: ['PERSON', 'PROJECT'] },
    ...inboxStatusWhere(false),
    OR: [{ home: 'PROJECT', projectId }, { id: { in: workedIn } }],
  }, userId)
  const opened = await prisma.conversation.findMany({ where: { id: { in: rows.map(r => r.id) } }, select: { id: true, openedById: true } })
  const mine = new Set(opened.filter(c => c.openedById === userId).map(c => c.id))
  // My agent conversations (agent conversations spec): only under `all`; `mine` is the viewer's other conversations.
  const agentOnes = filter === 'all' ? new Set<string>() : new Set(await agentConversationIdsFor(projectId, userId))
  return newestFirst(rows.filter(r => !agentOnes.has(r.id)).map(r => ({ ...r, openedByMe: mine.has(r.id) })))
}
