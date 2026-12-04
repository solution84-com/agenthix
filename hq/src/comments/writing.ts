/**
 * A person's changes to comments (the unit's comments spec, sections 5 and 11; security rules 1 and 16): add, edit or
 * delete (its author, while it was never sent), reply on the thread alone, edit or delete a reply (its author, until
 * someone answers it), and resolve (final). Each checks that the person sees what the comment is on and may post
 * there; the caps are enforced here on every write, under a lock, so two writes at once cannot pass a cap together;
 * hq writes the rows, and the browser never writes a state or a part.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import {
  COMMENT_CAPS, commentFileKey, isCommentId, isFileFingerprint, readCommentPart, type CommentPart, type CommentTarget, type CommentView,
} from '@agenthix/core'
import { commentFor, getComment, requireUser, targetFor } from './reading'
import { emitCommentChange, newCommentId, sealPart, sealWords, tiedConversations, threadsOf, COMMENT_NOT_FOUND } from './records'
import { fileNow, fileStateDeps } from './fileState'

type Ctx = { user?: { id: string } | null }

const NOTHING = 'Nothing was changed.'

/** A person's words, trimmed and within the cap, or the 400 that says why. */
export function requireWords(v: unknown, what = 'A comment'): string {
  const words = typeof v === 'string' ? v.trim() : ''
  if (!words) throw new HttpError(400, `Write something to post. ${NOTHING}`)
  if (words.length > COMMENT_CAPS.words) throw new HttpError(400, `${what} can be at most ${COMMENT_CAPS.words} characters. ${NOTHING}`)
  return words
}

function requirePosting(mayPost: boolean): void {
  if (!mayPost) throw new HttpError(403, `Commenting here needs you to be able to post where this file is: a member, not a viewer. ${NOTHING}`)
}

/** Takes a comment's row lock inside a transaction: replies, sends and resolves on one thread are taken in turn. */
export async function lockComment(tx: Prisma.TransactionClient, id: string): Promise<{ state: string } | null> {
  const rows = await tx.$queryRaw<{ state: string }[]>`SELECT state FROM "Comment" WHERE id = ${id} FOR UPDATE`
  return rows[0] ?? null
}

export type AddCommentArgs = { file: CommentTarget; part: CommentPart; says: string; fromPage?: boolean; fingerprint?: string; versions?: [string, string] }

/** `addComment`: posted at once for everyone who sees the file; pinned to the file as its holder says it is now. */
export const addComment = async (args: AddCommentArgs, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const { where, mayPost } = await targetFor(args?.file, userId)
  requirePosting(mayPost)
  const part = readCommentPart(args.part)
  if (!part) throw new HttpError(400, `That part can't be commented on. ${NOTHING}`)
  const says = requireWords(args.says)
  const versions = args.versions === undefined || args.versions === null ? null
    : Array.isArray(args.versions) && args.versions.length === 2 && (args.versions as unknown[]).every(isFileFingerprint) ? args.versions as [string, string] : undefined
  if (versions === undefined) throw new HttpError(400, `The Changes view's versions are two fingerprints. ${NOTHING}`)

  // The fingerprint is the holder's, never the browser's: one the browser saw that is not the file now is refused.
  const now = await fileNow(where.file, fileStateDeps)
  if (now.state === 'missing') throw new HttpError(409, `This file is no longer there. ${NOTHING}`)
  if (now.state === 'unreachable') throw new HttpError(503, `This file's site isn't answering right now; try again. ${NOTHING}`)
  if (isFileFingerprint(args.fingerprint) && now.fingerprint && args.fingerprint !== now.fingerprint) {
    throw new HttpError(409, `This file changed since you opened it; open it again to comment on it as it is now. ${NOTHING}`)
  }

  const fileKey = commentFileKey(where.file)
  const id = newCommentId()
  await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${fileKey}))`
    const open = await tx.comment.count({ where: { fileKey, state: 'open' } })
    if (open >= COMMENT_CAPS.openPerFile) {
      throw new HttpError(409, `This file has ${COMMENT_CAPS.openPerFile} open comments, the most it can hold; resolve some first. ${NOTHING}`)
    }
    await tx.comment.create({
      data: {
        id, fileKey, file: where.file as unknown as Prisma.InputJsonValue, artefactId: where.artefactId,
        attachmentId: where.attachmentId, sourcePlace: where.sourcePlace, conversationId: where.conversationId,
        channelId: where.channelId, byId: userId, part: sealPart(part), fromPage: args.fromPage === true,
        fileFingerprint: now.state === 'ready' ? now.fingerprint : null,
        fileVersion: now.state === 'ready' && !now.fingerprint ? now.version : null,
        ...(versions && { versions }), says: sealWords(says),
      },
    })
  })
  emitCommentChange([where.conversationId], id, 'added')
  return getComment({ commentId: id }, context)
}

async function requireOwnUnsent(commentId: string, userId: string) {
  const { row, mayPost } = await commentFor(commentId, userId)
  if (row.byId !== userId) throw new HttpError(403, `Only its author can change a comment. ${NOTHING}`)
  // As for posting: a Viewer, or anyone in a closed project, changes nothing there.
  requirePosting(mayPost)
  return row
}

const SENT = `This comment was sent to a conversation, so its words stay as they are; resolve it instead. ${NOTHING}`

/**
 * Under the comment's row lock, which a send also takes: it is still open and was never sent. Read-then-write without
 * the lock could pass while a send commits.
 */
async function requireUnsentIn(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const locked = await lockComment(tx, id)
  if (!locked) throw new HttpError(404, COMMENT_NOT_FOUND)
  if (locked.state !== 'open') throw new HttpError(409, RESOLVED)
  if ((await tx.commentSend.count({ where: { commentId: id } })) > 0) throw new HttpError(409, SENT)
}

export const editComment = async (args: { commentId: string; says: string }, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const row = await requireOwnUnsent(args?.commentId, userId)
  const says = requireWords(args.says)
  await prisma.$transaction(async tx => {
    await requireUnsentIn(tx, row.id)
    await tx.comment.update({ where: { id: row.id }, data: { says: sealWords(says), editedAt: new Date(), revision: { increment: 1 } } })
  })
  emitCommentChange([row.conversationId], row.id, 'edited')
  return getComment({ commentId: row.id }, context)
}

export const deleteComment = async (args: { commentId: string }, context: Ctx): Promise<{ deleted: true }> => {
  const userId = requireUser(context)
  const row = await requireOwnUnsent(args?.commentId, userId)
  await prisma.$transaction(async tx => {
    await requireUnsentIn(tx, row.id)
    await tx.comment.delete({ where: { id: row.id } })
  })
  emitCommentChange([row.conversationId], row.id, 'deleted')
  return { deleted: true }
}

export const RESOLVED = `This comment is resolved: its thread is closed. Something that comes back is a new comment. ${NOTHING}`

/** `resolveComment`: a person only, and final; no path reopens one. */
export const resolveComment = async (args: { commentId: string }, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const { row, mayPost } = await commentFor(args?.commentId, userId)
  requirePosting(mayPost)
  const at = new Date()
  const done = await prisma.comment.updateMany({
    where: { id: row.id, state: 'open' }, data: { state: 'resolved', resolvedById: userId, resolvedAt: at, revision: { increment: 1 } },
  })
  if (done.count !== 1) throw new HttpError(409, RESOLVED)
  const [thread] = await threadsOf([row])
  emitCommentChange(tiedConversations(thread), row.id, 'resolved', at)
  return getComment({ commentId: row.id }, context)
}

/**
 * Within a transaction holding the comment's lock: it is open and its thread has room. A reply's caller then writes
 * its row.
 */
export async function requireRoomIn(tx: Prisma.TransactionClient, commentId: string): Promise<void> {
  const locked = await lockComment(tx, commentId)
  if (!locked) throw new HttpError(404, COMMENT_NOT_FOUND)
  if (locked.state !== 'open') throw new HttpError(409, RESOLVED)
  const replies = await tx.commentReply.count({ where: { commentId } })
  if (replies >= COMMENT_CAPS.repliesPerThread) throw new HttpError(409, `This thread has ${COMMENT_CAPS.repliesPerThread} replies, the most it can hold. ${NOTHING}`)
}

/** `replyToComment`: a reply that stays on the comment, going to no conversation (the reply box's "stays on the comment"). */
export const replyToComment = async (args: { commentId: string; says: string }, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const { row, mayPost } = await commentFor(args?.commentId, userId)
  requirePosting(mayPost)
  const says = requireWords(args.says, 'A reply')
  const at = new Date()
  await prisma.$transaction(async tx => {
    await requireRoomIn(tx, row.id)
    await tx.commentReply.create({ data: { id: newCommentId(at), commentId: row.id, byUserId: userId, at, says: sealWords(says) } })
    await tx.comment.update({ where: { id: row.id }, data: { revision: { increment: 1 } } })
  })
  emitCommentChange([row.conversationId], row.id, 'replied', at)
  return getComment({ commentId: row.id }, context)
}

/** The author's own reply that stayed on the comment, still the thread's latest entry, on an open comment. */
async function ownLatestReply(tx: Prisma.TransactionClient, replyId: string, userId: string): Promise<string> {
  const reply = await tx.commentReply.findUnique({ where: { id: replyId }, select: { commentId: true, byUserId: true, byAgentId: true, sentToConversationId: true, at: true } })
  if (!reply || reply.byAgentId !== null || reply.byUserId !== userId) throw new HttpError(404, 'Reply not found')
  const locked = await lockComment(tx, reply.commentId)
  if (!locked || locked.state !== 'open') throw new HttpError(409, RESOLVED)
  if (reply.sentToConversationId) throw new HttpError(409, `This reply went to a conversation, so it stays as it is. ${NOTHING}`)
  const later = await tx.commentReply.count({ where: { commentId: reply.commentId, OR: [{ at: { gt: reply.at } }, { at: reply.at, id: { gt: replyId } }] } })
  if (later > 0) throw new HttpError(409, `Someone has answered this reply, so it stays as it is. ${NOTHING}`)
  return reply.commentId
}

async function requireReplyVisible(replyId: unknown, userId: string): Promise<{ commentId: string; mayPost: boolean }> {
  if (!isCommentId(replyId)) throw new HttpError(404, 'Reply not found')
  const reply = await prisma.commentReply.findUnique({ where: { id: replyId }, select: { commentId: true } })
  if (!reply) throw new HttpError(404, 'Reply not found')
  const { mayPost } = await commentFor(reply.commentId, userId)
  return { commentId: reply.commentId, mayPost }
}

export const editCommentReply = async (args: { replyId: string; says: string }, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const { commentId, mayPost } = await requireReplyVisible(args?.replyId, userId)
  requirePosting(mayPost)
  const says = requireWords(args.says, 'A reply')
  await prisma.$transaction(async tx => {
    await ownLatestReply(tx, args.replyId, userId)
    await tx.commentReply.update({ where: { id: args.replyId }, data: { says: sealWords(says), editedAt: new Date() } })
  })
  emitCommentChange([], commentId, 'edited')
  return getComment({ commentId }, context)
}

export const deleteCommentReply = async (args: { replyId: string }, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const { commentId, mayPost } = await requireReplyVisible(args?.replyId, userId)
  requirePosting(mayPost)
  await prisma.$transaction(async tx => {
    await ownLatestReply(tx, args.replyId, userId)
    await tx.commentReply.delete({ where: { id: args.replyId } })
  })
  return getComment({ commentId }, context)
}
