/**
 * The comment rows (`Comment`, `CommentReply`, `CommentSend`; adr-0205, the unit's comments record file): how hq reads
 * them, opened from their sealed columns, and what it tells a conversation's open screens when one changes. Only this
 * folder writes them, and the words and parts are sealed on the way in and opened only here, as a message body is.
 */
import { randomBytes } from 'node:crypto'
import { prisma } from 'wasp/server'
import {
  CONVERSATION_SOCKET, isCommentId, makeCommentId, readCommentPart, readCommentTarget,
  type CommentPart, type CommentState, type CommentTarget, type ConversationCommentEvent,
} from '@agenthix/core'
import { sendToConversationRoom } from '../conversations/coordinator/events'
import { openJson, openText, sealJson, sealText } from '../conversations/sealing'

export const COMMENT_NOT_FOUND = 'Comment not found'

export const newCommentId = (at: Date = new Date()) => makeCommentId(at, randomBytes(4).toString('hex'))

export const sealWords = sealText
export const sealPart = (part: CommentPart) => sealJson(part)
/**
 * The part an agent's reply said its change removed: kept as it was, with `removed` beside its fields, so the comment
 * reads *Unpinned* with what it pointed at. A later move seals a part without it.
 */
export const sealRemovedPart = (part: CommentPart) => sealJson({ ...part, removed: true })
export const sealMovedFrom = (moved: MovedFrom) => sealJson(moved)

/** `removed`: the reply said its change removed the part, which was `part`. */
export type MovedFrom = { part: CommentPart; fingerprint: string | null; removed?: true }

export const COMMENT_SELECT = {
  id: true, fileKey: true, file: true, artefactId: true, attachmentId: true, sourcePlace: true, conversationId: true,
  channelId: true, byId: true, at: true, part: true, fromPage: true, fileFingerprint: true, fileVersion: true,
  versions: true, says: true, state: true, resolvedById: true, resolvedAt: true, missingSince: true, editedAt: true,
  revision: true,
} as const

export const REPLY_SELECT = {
  id: true, commentId: true, byUserId: true, byAgentId: true, at: true, says: true, writtenInConversationId: true,
  writtenInChannelId: true, sentToConversationId: true, sentToChannelId: true, readPlaces: true, movedFrom: true,
  editedAt: true,
} as const

export const SEND_SELECT = {
  id: true, commentId: true, conversationId: true, channelId: true, messageId: true, byId: true, at: true, replyId: true,
} as const

/** A comment row as the database holds it, its sealed columns still sealed. */
export type StoredComment = {
  id: string; fileKey: string; file: unknown; artefactId: string | null; attachmentId: string | null
  sourcePlace: string | null; conversationId: string | null; channelId: string | null; byId: string | null; at: Date
  part: string; fromPage: boolean; fileFingerprint: string | null; fileVersion: string | null; versions: unknown
  says: string; state: string; resolvedById: string | null; resolvedAt: Date | null; missingSince: Date | null
  editedAt: Date | null; revision: number
}

/** A comment opened: its target read, its part and words in the clear. */
export type CommentRow = Omit<StoredComment, 'file' | 'part' | 'says' | 'state' | 'versions'> & {
  file: CommentTarget; part: CommentPart; says: string; state: CommentState; versions: [string, string] | null
  /** An agent's reply said the part was removed (`sealRemovedPart`). */
  removed?: true
}

export type StoredReply = {
  id: string; commentId: string; byUserId: string | null; byAgentId: string | null; at: Date; says: string
  writtenInConversationId: string | null; writtenInChannelId: string | null; sentToConversationId: string | null
  sentToChannelId: string | null; readPlaces: string[]; movedFrom: string | null; editedAt: Date | null
}

export type ReplyRow = Omit<StoredReply, 'says' | 'movedFrom'> & { says: string; movedFrom: MovedFrom | null }

export type SendRow = {
  id: string; commentId: string; conversationId: string; channelId: string | null; messageId: string
  byId: string | null; at: Date; replyId: string | null
}

function versionsOf(v: unknown): [string, string] | null {
  return Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'string') ? [v[0], v[1]] : null
}

export function openComment(row: StoredComment): CommentRow {
  const file = readCommentTarget(row.file)
  const stored = openJson<{ removed?: unknown }>(row.part)
  const part = readCommentPart(stored)
  // Only hq writes these columns, from values it checked; one that does not read back is an error, never guessed at.
  if (!file || !part) throw new Error(`Comment ${row.id} does not read back`)
  return {
    ...row, file, part, says: openText(row.says), state: row.state === 'resolved' ? 'resolved' : 'open',
    versions: versionsOf(row.versions), ...(stored?.removed === true && { removed: true as const }),
  }
}

export function openReply(row: StoredReply): ReplyRow {
  const moved = row.movedFrom ? openJson<{ part: unknown; fingerprint: unknown; removed?: unknown }>(row.movedFrom) : null
  const part = moved ? readCommentPart(moved.part) : null
  return {
    ...row, says: openText(row.says),
    movedFrom: moved && part
      ? { part, fingerprint: typeof moved.fingerprint === 'string' ? moved.fingerprint : null, ...(moved.removed === true && { removed: true as const }) }
      : null,
  }
}

export async function findComment(id: unknown): Promise<CommentRow | null> {
  if (!isCommentId(id)) return null
  const row = await prisma.comment.findUnique({ where: { id }, select: COMMENT_SELECT })
  return row ? openComment(row) : null
}

export type CommentThread = { comment: CommentRow; replies: ReplyRow[]; sends: SendRow[] }

/** Comments with their replies (in order) and sends, each opened. */
export async function threadsOf(comments: CommentRow[]): Promise<CommentThread[]> {
  if (comments.length === 0) return []
  const ids = comments.map(c => c.id)
  const [replies, sends] = await Promise.all([
    prisma.commentReply.findMany({ where: { commentId: { in: ids } }, select: REPLY_SELECT, orderBy: [{ at: 'asc' }, { id: 'asc' }] }),
    prisma.commentSend.findMany({ where: { commentId: { in: ids } }, select: SEND_SELECT, orderBy: [{ at: 'asc' }, { id: 'asc' }] }),
  ])
  return comments.map(comment => ({
    comment,
    replies: replies.filter(r => r.commentId === comment.id).map(openReply),
    sends: sends.filter(s => s.commentId === comment.id),
  }))
}

/** Tells each conversation's open screens a comment tied to it changed: ids and a time only. */
export function emitCommentChange(conversationIds: Iterable<string | null>, commentId: string, change: ConversationCommentEvent['change'], at: Date = new Date()): void {
  for (const conversationId of new Set([...conversationIds].filter((c): c is string => !!c))) {
    const event: ConversationCommentEvent = { conversationId, commentId, change, at: at.toISOString() }
    // Only to those who may see what the comment is on, in the part it is tied to (the one rule).
    sendToConversationRoom(conversationId, CONVERSATION_SOCKET.comment, event, { comment: commentId })
  }
}

/** The conversations a comment is tied to: its own (an artefact's or attachment's) and every one it was sent to. */
export function tiedConversations(thread: Pick<CommentThread, 'comment' | 'sends'>): string[] {
  return [thread.comment.conversationId, ...thread.sends.map(s => s.conversationId)].filter((c): c is string => !!c)
}
