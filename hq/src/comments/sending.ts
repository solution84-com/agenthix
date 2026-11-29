/**
 * Sending comments with a person's message (the unit's comments spec, section 6, *Send to chat* and *A reply sent
 * from the thread*; security rules 4, 5, 16 and 17). Two steps, around the message's own admission:
 *
 * 1. **Before** (`prepareCommentSend`): every comment named is checked to be open, seen by the sender who may post
 *    on it, and to fit the part of the conversation the message goes to; a reply is checked to go to a conversation
 *    the comment was sent to, which the sender reads and posts in. Any failure refuses the message whole, and nothing
 *    is posted. The message's copy of each comment is built here, filtered for every reader of that part.
 * 2. **In the message's transaction** (`recordCommentSendIn`): each comment's row lock is taken and its state checked
 *    again, then a `CommentSend` per comment (and the `CommentReply` for a reply) is written with the message, so if
 *    admission fails no send is recorded; a message sent again with the same client id records nothing new.
 *
 * The comments carry no authority: the turn acts for the message's sender (adr-0082); each comment and reply is
 * presented in its author's words under its author's name.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { COMMENT_CAPS, isArtefactTarget, isCommentId, isPlaceTarget } from '@agenthix/core'
import { cachedDeps, readsAgentWords, seesTarget, type CommentAccessDeps } from './access'
import { commentAccessDeps } from './accessDeps'
import { copyOf, placesOfCopies, type CommentCopy, type CopyNames } from './copies'
import { fitReply, fitSend, type FitDeps } from './fitting'
import { everyReader, MAIN_TARGET, partReaderDeps, type PartReaderDeps, type PartTarget } from './readers'
import { COMMENT_NOT_FOUND, findComment, newCommentId, sealWords, threadsOf, emitCommentChange, tiedConversations, type CommentRow, type CommentThread } from './records'
import { requireWords, requireRoomIn, RESOLVED, lockComment } from './writing'
import { usernames } from '../projects/onBehalfOfOperations'
import { MAIN_PART, PART_NOT_FOUND, type SendPart } from '../conversations/parts'
import { routeIn } from '../conversations/store/routing'

export const REFUSED = 'The message was not sent, and the box keeps everything.'

export type PreparedCommentSend = {
  threads: CommentThread[]
  copies: CommentCopy[]
  /** The places the copies' content came from, added to the message's own source places. */
  places: string[]
  /** For a reply from the thread: the comment and the reply's words, which are the message's text. */
  reply: { commentId: string; says: string } | null
  /** The part the message goes to: the one asked for, or where the comments it carries may go (fitting.ts). */
  target: PartTarget
}

export type SendArgs = { comments?: unknown; replyTo?: unknown; text?: unknown }

function requireIds(v: unknown): string[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v) || v.length > COMMENT_CAPS.perMessage || !v.every(isCommentId) || new Set(v).size !== v.length) {
    throw new HttpError(400, `A message carries at most ${COMMENT_CAPS.perMessage} comments, each once. ${REFUSED}`)
  }
  return v as string[]
}

async function names(threads: CommentThread[]): Promise<CopyNames> {
  const people = new Set<string>()
  const agents = new Set<string>()
  const places = new Set<string>()
  const artefacts = new Set<string>()
  const attachments = new Set<string>()
  for (const { comment, replies } of threads) {
    if (comment.byId) people.add(comment.byId)
    for (const r of replies) {
      if (r.byUserId) people.add(r.byUserId)
      if (r.byAgentId) agents.add(r.byAgentId)
    }
    if (isPlaceTarget(comment.file) && comment.file.loc.ownerType === 'project') places.add(comment.file.loc.ownerId)
    else if (isArtefactTarget(comment.file)) artefacts.add(comment.file.artefact)
    else if ('attachment' in comment.file) attachments.add(comment.file.attachment)
  }
  const [personNames, agentRows, projectRows, artefactRows, attachmentRows] = await Promise.all([
    usernames([...people]),
    prisma.agent.findMany({ where: { id: { in: [...agents] } }, select: { id: true, name: true } }),
    prisma.project.findMany({ where: { id: { in: [...places] } }, select: { id: true, name: true } }),
    prisma.conversationArtefact.findMany({ where: { id: { in: [...artefacts] } }, select: { id: true, title: true } }),
    prisma.conversationAttachment.findMany({ where: { id: { in: [...attachments] } }, select: { id: true, name: true } }),
  ])
  const agentName = new Map(agentRows.map(a => [a.id, a.name]))
  const projectName = new Map(projectRows.map(p => [p.id, p.name]))
  const artefactTitle = new Map(artefactRows.map(a => [a.id, a.title]))
  const attachmentName = new Map(attachmentRows.map(a => [a.id, a.name]))
  return {
    person: id => (id && personNames.get(id)) || 'A former member',
    agent: id => (id && agentName.get(id)) || 'A removed agent',
    on({ comment: { file } }) {
      if (isPlaceTarget(file)) {
        const name = file.path.split('/').pop() ?? file.path
        const where = file.loc.ownerType === 'user' ? 'their own space' : projectName.get(file.loc.ownerId) ?? 'a project'
        const folder = file.loc.taskId ? `the task's folder, ${file.path}` : file.loc.workspaceId ? `a workspace, ${file.path}` : `files/${file.path}`
        return `${JSON.stringify(name)} in ${where} (${folder})`
      }
      if (isArtefactTarget(file)) return `${JSON.stringify(file.path)} of the artefact ${JSON.stringify(artefactTitle.get(file.artefact) ?? 'Untitled')}`
      return `the attachment ${JSON.stringify(attachmentName.get(file.attachment) ?? 'a file')}`
    },
  }
}

export type SendDeps = { access: CommentAccessDeps; readers: PartReaderDeps; channelOf: FitDeps['channelOf'] }
export const liveSendDeps = (): SendDeps => ({
  access: cachedDeps(commentAccessDeps),
  readers: partReaderDeps,
  async channelOf(conversationId, place) {
    const row = await prisma.conversationChannel.findUnique({ where: { conversationId_place: { conversationId, place } }, select: { id: true } })
    return row?.id ?? null
  },
})

export type FittedCarry = { rows: CommentRow[]; threads: CommentThread[]; target: PartTarget; replyTo: string | null }

/**
 * Checks every comment a message carries for this sender, and decides the part it goes to (fitting.ts); null when it
 * carries none. `conversationId` is the conversation the sender may speak in (the caller checked); `asked` the part
 * the message box named (the main conversation when it named none), and `named` whether it named one: a reply that
 * names none goes to where its comment was last sent. Refused, it throws with why, in words.
 */
export async function fitCarried(args: SendArgs, conversationId: string, asked: PartTarget, named: boolean, userId: string, deps: SendDeps): Promise<FittedCarry | null> {
  const ids = requireIds(args?.comments)
  const replyTo = args?.replyTo
  if (replyTo !== undefined && replyTo !== null && !isCommentId(replyTo)) throw new HttpError(400, `That is not a comment to reply to. ${REFUSED}`)
  if (ids.length === 0 && !replyTo) return null
  if (replyTo && ids.includes(replyTo as string)) throw new HttpError(400, `A reply carries its own comment already. ${REFUSED}`)
  const all = replyTo ? [replyTo as string, ...ids] : ids
  if (all.length > COMMENT_CAPS.perMessage) throw new HttpError(400, `A message carries at most ${COMMENT_CAPS.perMessage} comments. ${REFUSED}`)

  const rows: CommentRow[] = []
  for (const id of all) {
    const row = await findComment(id)
    const seen = row && (await seesTarget(row, userId, deps.access))
    if (!row || !seen) throw new HttpError(404, `${COMMENT_NOT_FOUND}. ${REFUSED}`)
    if (row.state !== 'open') throw new HttpError(409, `${RESOLVED} ${REFUSED}`)
    if (!seen.mayPost) throw new HttpError(403, `Sending a comment needs you to be able to post where its file is. ${REFUSED}`)
    rows.push(row)
  }
  const threads = await threadsOf(rows)

  // Where it goes, decided now: a reply is fitted again, since access may have changed since its comment was sent.
  const fit: FitDeps = { ...deps.readers, location: deps.access.location, part: deps.access.part, channelOf: deps.channelOf }
  const fitted = replyTo
    ? await fitReply(rows[0], threads[0].sends, rows.slice(1), conversationId, named ? asked : null, userId, fit)
    : await fitSend(rows, conversationId, asked, userId, fit)
  if ('refused' in fitted) throw new HttpError(409, `${fitted.refused} ${REFUSED}`)
  return { rows, threads, target: fitted.target, replyTo: (replyTo as string | undefined) ?? null }
}

/** `fitCarried`, then what the message carries: the reply's words and each comment's copy, for the part it goes to. */
export async function prepareCommentSend(args: SendArgs, conversationId: string, asked: PartTarget, named: boolean, userId: string, deps: SendDeps = liveSendDeps()): Promise<PreparedCommentSend | null> {
  const carried = await fitCarried(args, conversationId, asked, named, userId, deps)
  if (!carried) return null
  const { threads, target, replyTo } = carried

  let reply: PreparedCommentSend['reply'] = null
  if (replyTo) {
    const says = requireWords(args.text, 'A reply')
    if (threads[0].replies.length >= COMMENT_CAPS.repliesPerThread) throw new HttpError(409, `This thread has ${COMMENT_CAPS.repliesPerThread} replies, the most it can hold. ${REFUSED}`)
    reply = { commentId: replyTo as string, says }
  }

  // An agent's reply keeps its words in the copy only if every reader of the part it goes to may read them.
  const wordsGo = new Set<string>()
  for (const t of threads) {
    for (const r of t.replies) {
      if (r.byAgentId === null) continue
      if (await everyReader(conversationId, target, u => readsAgentWords(r, u, deps.access), deps.readers)) wordsGo.add(r.id)
    }
  }
  const copyNames = await names(threads)
  const copies = threads.map(t => copyOf(t, copyNames, id => wordsGo.has(id)))
  return { threads, copies, places: placesOfCopies(copies), reply, target }
}

/** The conversation a first message is checked for, before it exists: no record of its own, no channel. */
export const NEW_CONVERSATION = ''

/**
 * The comments a new conversation's first message carries, checked as the conversation is created (not when their
 * chips were made): each must be open, seen by the starter who may post on it, and seen by everyone it starts with,
 * since its main conversation is the only part it has. An artefact's or attachment's comment belongs to its own
 * conversation, so never fits a new one. A first message is never a reply.
 */
export async function prepareFirstMessageComments(comments: unknown, startingWith: readonly string[], userId: string, deps: SendDeps = liveSendDeps()): Promise<PreparedCommentSend | null> {
  const readers: PartReaderDeps = {
    async readers(conversationId, channelId) { return conversationId === NEW_CONVERSATION && channelId === null ? [...startingWith] : [] },
    async placeReaders() { return [] },
  }
  return prepareCommentSend({ comments }, NEW_CONVERSATION, MAIN_TARGET, false, userId, { ...deps, readers, channelOf: async () => null })
}

/** What the message's body gains: the ids for chips, the reply's comment, and the copies (a key no view carries). */
export function bodyOf(prepared: PreparedCommentSend): Record<string, unknown> {
  return {
    comments: prepared.threads.map(t => ({ id: t.comment.id })),
    ...(prepared.reply && { replyTo: prepared.reply.commentId }),
    commentCopies: prepared.copies,
  }
}

/**
 * Within the message's transaction, before it is stored: the part the comments go to, as a message is written to it.
 * A place's channel not opened yet is opened here, by the one rule's own opener, so a refused message opens nothing.
 */
export async function openTargetIn(tx: Prisma.TransactionClient, conversationId: string, target: PartTarget): Promise<SendPart> {
  if (target.channelId !== null) {
    const channel = await tx.conversationChannel.findFirst({ where: { id: target.channelId, conversationId }, select: { id: true, place: true } })
    if (!channel) throw new HttpError(404, PART_NOT_FOUND)
    return { channelId: channel.id, place: channel.place }
  }
  if (target.place === null) return MAIN_PART
  const routed = await routeIn(tx, conversationId, [target.place])
  // The one rule would show it to everyone now: the fit was made for the channel's readers, so nothing goes wider.
  if (!routed || routed.place !== target.place) throw new HttpError(409, `The comments' place's channel could not be opened. ${REFUSED}`)
  return routed
}

/** Within the message's transaction, once it was stored: the sends, and the reply, with each comment checked again. */
export async function recordCommentSendIn(tx: Prisma.TransactionClient, prepared: PreparedCommentSend, at: { conversationId: string; channelId: string | null; messageId: string; userId: string }): Promise<void> {
  const now = new Date()
  let replyId: string | null = null
  if (prepared.reply) {
    await requireRoomIn(tx, prepared.reply.commentId)
    replyId = newCommentId(now)
    await tx.commentReply.create({
      data: {
        id: replyId, commentId: prepared.reply.commentId, byUserId: at.userId, at: now, says: sealWords(prepared.reply.says),
        sentToConversationId: at.conversationId, sentToChannelId: at.channelId,
      },
    })
  }
  for (const { comment } of prepared.threads) {
    const locked = await lockComment(tx, comment.id)
    if (!locked) throw new HttpError(404, `${COMMENT_NOT_FOUND}. ${REFUSED}`)
    if (locked.state !== 'open') throw new HttpError(409, `${RESOLVED} ${REFUSED}`)
    await tx.commentSend.create({
      data: {
        commentId: comment.id, conversationId: at.conversationId, channelId: at.channelId, messageId: at.messageId,
        byId: at.userId, at: now, replyId: comment.id === prepared.reply?.commentId ? replyId : null,
      },
    })
    await tx.comment.update({ where: { id: comment.id }, data: { revision: { increment: 1 } } })
  }
}

/** After the message was admitted: the comments' open screens are told. */
export function announceCommentSend(prepared: PreparedCommentSend, conversationId: string): void {
  for (const t of prepared.threads) {
    emitCommentChange([...tiedConversations(t), conversationId], t.comment.id, prepared.reply?.commentId === t.comment.id ? 'replied' : 'sent')
  }
}
