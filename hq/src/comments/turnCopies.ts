/**
 * The copies a lead's turn reads (the agent's side, section 1): message views carry no copy (`toMessageView` leaves
 * it out, so no screen gets one), so the turn's own read puts each message's copies back from its sealed body. Only
 * the lead's context reads through here.
 */
import { prisma } from 'wasp/server'
import type { ConversationMessageView } from '../shared/conversations/protocol'
import { openJson } from '../conversations/sealing'

export async function withCommentCopies(page: ConversationMessageView[]): Promise<ConversationMessageView[]> {
  const ids = page.filter(m => m.role === 'PERSON' && m.kind === 'TEXT' && Array.isArray((m.body as { comments?: unknown }).comments)).map(m => m.id)
  if (ids.length === 0) return page
  const rows = await prisma.conversationMessage.findMany({ where: { id: { in: ids } }, select: { id: true, body: true } })
  const copies = new Map(rows.map(r => [r.id, openJson<{ commentCopies?: unknown }>(r.body).commentCopies]))
  return page.map(m => (copies.has(m.id) ? ({ ...m, body: { ...m.body, commentCopies: copies.get(m.id) } } as unknown as ConversationMessageView) : m))
}
