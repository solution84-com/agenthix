/**
 * A person's reads of comments (the unit's comments spec, sections 6, 8 and 11): a file's or an artefact's comments,
 * one comment, and the comment chips of a sent message. Every read decides again who sees what (security rules 2 and
 * 10): a comment on what the reader cannot see is answered exactly as one that does not exist.
 */
import { HttpError, prisma } from 'wasp/server'
import {
  commentFileKey, readCommentTarget, type CommentFileState, type CommentsSeenBy, type CommentTarget, type CommentView,
} from '@agenthix/core'
import { cachedDeps, seesTarget, type CommentAccessDeps } from './access'
import { commentAccessDeps } from './accessDeps'
import { COMMENT_NOT_FOUND, COMMENT_SELECT, findComment, openComment, threadsOf, type CommentRow, type CommentThread } from './records'
import { commentView, type ViewDeps } from './views'
import { fileNow, fileStateDeps, stateAgainst, type FileNow } from './fileState'
import { whereOf, type TargetWhere } from './targets'
import { noteMissing } from './missing'
import { withNames } from './names'

type Ctx = { user?: { id: string } | null }

export function requireUser(context: Ctx): string {
  if (!context.user) throw new HttpError(401)
  return context.user.id
}

export const viewDeps = (access: CommentAccessDeps): ViewDeps => ({
  part: access.part,
  place: access.place,
  async conversation(conversationId, channelId) {
    const [c, ch] = await Promise.all([
      prisma.conversation.findUnique({ where: { id: conversationId }, select: { title: true } }),
      channelId ? prisma.conversationChannel.findUnique({ where: { id: channelId }, select: { place: true } }) : null,
    ])
    return { title: c?.title ?? 'Untitled conversation', channelPlace: ch?.place ?? null }
  },
})

export function requireTarget(file: unknown): CommentTarget {
  const target = readCommentTarget(file)
  if (!target) throw new HttpError(400, 'Name a file in a place, an artefact\'s file or an attachment to comment on. Nothing was changed.')
  return target
}

/** The target as this person sees it, or 404 when they do not see it at all. */
export async function targetFor(file: unknown, userId: string, access: CommentAccessDeps = commentAccessDeps): Promise<{ where: TargetWhere; mayPost: boolean }> {
  const where = await whereOf(requireTarget(file))
  const seen = where && (await seesTarget(where, userId, access))
  if (!where || !seen) throw new HttpError(404, COMMENT_NOT_FOUND)
  return { where, mayPost: seen.mayPost }
}

/** One comment as this person sees it, or 404. */
export async function commentFor(commentId: unknown, userId: string, access: CommentAccessDeps = commentAccessDeps): Promise<{ row: CommentRow; mayPost: boolean }> {
  const row = await findComment(commentId)
  const seen = row && (await seesTarget(row, userId, access))
  if (!row || !seen) throw new HttpError(404, COMMENT_NOT_FOUND)
  return { row, mayPost: seen.mayPost }
}

async function seenByOf(where: TargetWhere): Promise<CommentsSeenBy | null> {
  if (where.conversationId) {
    const [c, ch] = await Promise.all([
      prisma.conversation.findUnique({ where: { id: where.conversationId }, select: { title: true } }),
      where.channelId ? prisma.conversationChannel.findUnique({ where: { id: where.channelId }, select: { place: true, title: true } }) : null,
    ])
    return { kind: 'conversation', conversationId: where.conversationId, title: c?.title ?? 'Untitled conversation', channelPlace: ch?.place ?? null, channelName: ch?.title ?? null }
  }
  if (!where.sourcePlace) return null
  const [kind, id] = where.sourcePlace.split(':')
  if (kind === 'person') return { kind: 'place', place: where.sourcePlace, name: 'Your space' }
  const project = await prisma.project.findUnique({ where: { id }, select: { name: true } })
  return { kind: 'place', place: where.sourcePlace, name: project?.name ?? 'a project' }
}

export async function viewsFor(threads: CommentThread[], userId: string, mayPost: boolean, fileStateOf: (c: CommentRow) => CommentFileState, access: CommentAccessDeps): Promise<CommentView[]> {
  const deps = viewDeps(access)
  return withNames(await Promise.all(threads.map(t => commentView(t, userId, mayPost, t.comment.state === 'resolved' ? 'same' : fileStateOf(t.comment), deps))), userId)
}

export type FileCommentsResult = {
  seenBy: CommentsSeenBy | null
  /** The file now: `ready` with its fingerprint (what an Add is pinned to), `missing`, or `unreachable`. */
  file: FileNow
  open: CommentView[]
  resolved: CommentView[]
  /** Open comments whose latest entry is an agent's reply. */
  toReview: number
  mayPost: boolean
}

/** `getFileComments({ file })`: every comment on one file or artefact file, open and resolved, for this reader. */
export const getFileComments = async (args: { file: CommentTarget }, context: Ctx): Promise<FileCommentsResult> => {
  const userId = requireUser(context)
  const access = cachedDeps(commentAccessDeps)
  const { where, mayPost } = await targetFor(args?.file, userId, access)
  const [rows, now, seenBy] = await Promise.all([
    prisma.comment.findMany({ where: { fileKey: commentFileKey(where.file) }, select: COMMENT_SELECT, orderBy: [{ at: 'asc' }, { id: 'asc' }] }),
    fileNow(where.file, fileStateDeps),
    seenByOf(where),
  ])
  const comments = rows.map(openComment)
  await noteMissing(comments, now)
  const views = await viewsFor(await threadsOf(comments), userId, mayPost, c => stateAgainst(now, c), access)
  const open = views.filter(v => v.state === 'open')
  return { seenBy, file: now, open, resolved: views.filter(v => v.state === 'resolved'), toReview: open.filter(v => v.toReview).length, mayPost }
}

/** `getComment({ commentId })`: one comment, as a link or a chip opens it. */
export const getComment = async (args: { commentId: string }, context: Ctx): Promise<CommentView> => {
  const userId = requireUser(context)
  const access = cachedDeps(commentAccessDeps)
  const { row, mayPost } = await commentFor(args?.commentId, userId, access)
  const now = row.state === 'open' ? await fileNow(row.file, fileStateDeps) : null
  if (now) await noteMissing([row], now)
  const [thread] = await threadsOf([row])
  const [view] = await viewsFor([thread], userId, mayPost, c => (now ? stateAgainst(now, c) : 'unknown'), access)
  return view
}
