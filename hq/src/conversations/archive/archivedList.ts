/**
 * The archived conversations of a place, and finding one by what it was about: its title, its agent, and the words
 * in its latest messages (the record is sealed, so those are opened here, a bounded number at a time).
 */
import { prisma } from 'wasp/server'
import type { ConversationSummaryView } from '../../shared/conversations/protocol'
import { openJson } from '../sealing'
import { AGENT_SELECT, toSummaryView } from '../conversationQueries'
import { viewerFilter } from '../members/reading'

export const ARCHIVED_LIST_LIMIT = 200
/** How many of a conversation's latest messages a search reads, so a search costs the same however long they are. */
const SCANNED_MESSAGES = 100

/** Whose they are: a member's. */
type Where = { home: 'PERSON' | 'PROJECT'; projectId?: string } & ({ openedById: string } | { members: { some: { personId: string } } })

/** Only in what this person may see of it (the one rule, members/reading.ts): a search never finds what a read would hide. */
async function saysIt(conversationId: string, needle: string, userId: string): Promise<boolean> {
  const shown = await viewerFilter(conversationId, userId)
  const found = await prisma.conversationMessage.findMany({
    where: { conversationId, kind: 'TEXT', ...shown.where() },
    select: { body: true, sourcePlaces: true, channelId: true },
    orderBy: { seq: 'desc' },
    take: SCANNED_MESSAGES,
  })
  const rows = found.filter(row => shown.sees(row))
  return rows.some((row) => {
    try {
      return (openJson<{ text?: unknown }>(row.body).text as string | undefined)?.toLowerCase().includes(needle) ?? false
    } catch {
      return false
    }
  })
}

export async function archivedConversations(where: Where, query: string | undefined, userId: string): Promise<ConversationSummaryView[]> {
  const rows = await prisma.conversation.findMany({
    where: { ...where, status: 'ARCHIVED' },
    include: { agent: AGENT_SELECT },
    orderBy: { lastMessageAt: 'desc' },
    take: ARCHIVED_LIST_LIMIT,
  })
  const needle = query?.trim().toLowerCase()
  if (!needle) return rows.map(toSummaryView)
  const kept: typeof rows = []
  for (const row of rows) {
    if ((row.title ?? '').toLowerCase().includes(needle) || (row.agent?.name ?? '').toLowerCase().includes(needle) || await saysIt(row.id, needle, userId)) kept.push(row)
  }
  return kept.map(toSummaryView)
}
