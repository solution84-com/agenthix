/**
 * A comment as one person reads it (core's `CommentView`; the unit's comments spec, sections 5, 6 and 8): its thread
 * and sends joined in, each filtered for that reader at this read (security rules 2, 3 and 9).
 *
 * - An agent's reply shows its words only to a reader of the part it was written in who can access every place its
 *   turn read; to anyone else `says: null` ("replied in a conversation"), and its move, which quotes the file they see.
 * - A send, or a person's reply that went to a conversation, names the conversation only to a reader of it.
 * - A person's reply shows its words to everyone who sees the comment: they are that person's own words on it.
 */
import type { CommentConversationRef, CommentFileState, CommentReplyView, CommentSendView, CommentView } from '@agenthix/core'
import { readsAgentWords, readsConversation, type CommentAccessDeps } from './access'
import type { CommentThread, ReplyRow } from './records'

export type ViewDeps = Pick<CommentAccessDeps, 'part' | 'place'> & {
  /** A conversation's title and a channel's place, for a reader already known to read it. */
  conversation(conversationId: string, channelId: string | null): Promise<{ title: string; channelPlace: string | null }>
}

const iso = (d: Date | null) => d?.toISOString() ?? null

async function refFor(conversationId: string | null, channelId: string | null, userId: string, deps: ViewDeps): Promise<CommentConversationRef> {
  if (!conversationId || !(await readsConversation(conversationId, channelId, userId, deps))) return null
  const { title, channelPlace } = await deps.conversation(conversationId, channelId)
  return { id: conversationId, title, channelPlace }
}

/** Whether the thread's latest entry is an agent's (no screen says "to review" any more; kept for the screens that may use it). */
export function waitsForPerson(replies: readonly Pick<ReplyRow, 'byAgentId'>[]): boolean {
  const last = replies[replies.length - 1]
  return !!last && last.byAgentId !== null
}

async function replyView(r: ReplyRow, isLast: boolean, open: boolean, userId: string, deps: ViewDeps): Promise<CommentReplyView> {
  const agent = r.byAgentId !== null
  const says = agent ? ((await readsAgentWords(r, userId, deps)) ? r.says : null) : r.says
  return {
    id: r.id,
    by: agent ? { kind: 'agent', id: r.byAgentId } : { kind: 'person', id: r.byUserId },
    at: r.at.toISOString(),
    says,
    ...(agent && { writtenIn: await refFor(r.writtenInConversationId, r.writtenInChannelId, userId, deps) }),
    ...(!agent && r.sentToConversationId && { wentTo: await refFor(r.sentToConversationId, r.sentToChannelId, userId, deps) }),
    movedFrom: r.movedFrom,
    // Until someone answers it; one that went to a conversation was read there, so it stays as it is.
    mayChange: !agent && open && isLast && r.byUserId === userId && r.sentToConversationId === null,
    editedAt: iso(r.editedAt),
  }
}

export async function commentView(thread: CommentThread, userId: string, mayPost: boolean, fileState: CommentFileState, deps: ViewDeps): Promise<CommentView> {
  const { comment: c, replies, sends } = thread
  const open = c.state === 'open'
  const sendViews: CommentSendView[] = await Promise.all(sends.map(async s => {
    const conversation = await refFor(s.conversationId, s.channelId, userId, deps)
    return { conversation, messageId: conversation ? s.messageId : null, by: s.byId, at: s.at.toISOString(), asReply: s.replyId !== null }
  }))
  return {
    id: c.id, file: c.file, sourcePlace: c.sourcePlace, by: c.byId, at: c.at.toISOString(), part: c.part,
    ...(c.removed && { removed: true as const }),
    fromPage: c.fromPage, fileFingerprint: c.fileFingerprint, fileVersion: c.fileVersion, versions: c.versions,
    says: c.says, state: c.state,
    resolved: c.state === 'resolved' && c.resolvedAt ? { by: c.resolvedById, at: c.resolvedAt.toISOString() } : null,
    missingSince: iso(c.missingSince), fileState, editedAt: iso(c.editedAt),
    toReview: open && waitsForPerson(replies),
    mayChange: open && c.byId === userId && sends.length === 0,
    mayPost: open && mayPost,
    replies: await Promise.all(replies.map((r, i) => replyView(r, i === replies.length - 1, open, userId, deps))),
    sends: sendViews,
  }
}
