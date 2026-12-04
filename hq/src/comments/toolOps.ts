/**
 * The comment tools' hq side (the unit's comments spec, *the agent's side*; security rules 6 to 9 and 14 to 17).
 * Each call is the calling run's, found from its capability (`callingWorker`); it sees only
 * comments sent to that worker's own conversation, in its own channel and what it may read of the main conversation
 * (toolScope.ts), and answers any other id exactly as an unknown one. Its only change is a reply, which may move the
 * comment under the checks in moving.ts.
 */
import { createHash } from 'node:crypto'
import { prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import {
  COMMENT_CAPS, COMMENT_LIST_STATES, commentFileKey, isRemovedPart, readPartTarget,
  type CommentForAgent, type CommentListState, type CommentToolResult,
} from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { callingWorker, type CallingWorker } from '../artefacts/caller'
import { requireRunPersonWorks } from '../server/controlplane/runStanding'
import { unionPlaces } from '../conversations/sourcePlaces'
import { cachedDeps, readsAgentWords } from './access'
import { commentAccessDeps } from './accessDeps'
import { everyReader, partReaderDeps } from './readers'
import { COMMENT_SELECT, REPLY_SELECT, emitCommentChange, findComment, newCommentId, openComment, openReply, sealMovedFrom, sealPart, sealRemovedPart, sealWords, threadsOf, tiedConversations, type CommentThread } from './records'
import { fileNow, fileStateDeps, stateAgainst } from './fileState'
import { readOnlyOwnPlace, waitsForWorker, workerReachesComment } from './toolScope'
import { givenTo, noteGiven, shownBy } from './baseline'
import { checkMove, checkRemoval, publishedText, quoteOnSite } from './moving'
import { usernames } from '../projects/onBehalfOfOperations'

type Args = { runId?: string; state?: unknown; file?: unknown; id?: unknown; words?: unknown; part?: unknown }

const LIST_MAX = 100

async function reachable(worker: CallingWorker, id: unknown): Promise<CommentThread | null> {
  const comment = await findComment(id)
  if (!comment) return null
  const [thread] = await threadsOf([comment])
  return workerReachesComment(worker, thread.sends, comment) ? thread : null
}

/** The thread as this worker may be given it: agents' words only where every reader of its part, and it, may read them. */
async function threadFor(worker: CallingWorker, thread: CommentThread, names: { person: Map<string, string>; agent: Map<string, string> }) {
  const access = cachedDeps(commentAccessDeps)
  const kept = thread.replies.slice(-COMMENT_CAPS.repliesInTurn)
  const entries = await Promise.all(kept.map(async r => {
    const agent = r.byAgentId !== null
    const words = !agent || (readOnlyOwnPlace(worker, r.readPlaces)
      && await everyReader(worker.conversationId, worker.channelId, u => readsAgentWords(r, u, access), partReaderDeps))
    return {
      by: agent ? names.agent.get(r.byAgentId ?? '') ?? 'A removed agent' : names.person.get(r.byUserId ?? '') ?? 'A former member',
      agent, says: words ? r.says : null, ...(r.movedFrom && { movedFrom: r.movedFrom.part }), ...(r.movedFrom?.removed && { removed: true as const }),
    }
  }))
  return { entries, earlier: thread.replies.length - kept.length }
}

function onWords(thread: CommentThread): string {
  const f = thread.comment.file
  if ('loc' in f) return `${f.path.split('/').pop()} (${f.loc.taskId ? `task folder, ${f.path}` : f.loc.workspaceId ? `workspace, ${f.path}` : `files/${f.path}`})`
  if ('artefact' in f) return `${f.path} of artefact ${f.artefact}`
  return `attachment ${f.attachment}`
}

export async function commentsListOp(ctx: CallerContext, args: Args): Promise<CommentToolResult['comments_list']> {
  const worker = await callingWorker(ctx, args?.runId, 'comments_list')
  const state: CommentListState = (COMMENT_LIST_STATES as readonly unknown[]).includes(args.state) ? args.state as CommentListState : 'waiting'
  const sends = await prisma.commentSend.findMany({ where: { conversationId: worker.conversationId }, select: { commentId: true } })
  const ids = [...new Set(sends.map(s => s.commentId))]
  const rows = ids.length === 0 ? [] : await prisma.comment.findMany({
    where: { id: { in: ids }, ...(state === 'open' || state === 'waiting' ? { state: 'open' } : state === 'resolved' ? { state: 'resolved' } : {}) },
    select: COMMENT_SELECT, orderBy: [{ at: 'asc' }, { id: 'asc' }],
  })
  let threads = (await threadsOf(rows.map(openComment))).filter(t => workerReachesComment(worker, t.sends, t.comment))
  if (state === 'waiting') threads = threads.filter(t => waitsForWorker(worker.conversationId, t.comment.state, t.replies))
  if (typeof args.file === 'string' && args.file) {
    threads = threads.filter(t => ('path' in t.comment.file && t.comment.file.path === args.file) || commentFileKey(t.comment.file) === args.file || onWords(t) === args.file)
  }
  threads = threads.slice(-LIST_MAX)

  const people = new Set<string>(); const agents = new Set<string>()
  for (const t of threads) {
    if (t.comment.byId) people.add(t.comment.byId)
    for (const r of t.replies) { if (r.byUserId) people.add(r.byUserId); if (r.byAgentId) agents.add(r.byAgentId) }
  }
  const [person, agentRows] = await Promise.all([usernames([...people]), prisma.agent.findMany({ where: { id: { in: [...agents] } }, select: { id: true, name: true } })])
  const names = { person, agent: new Map(agentRows.map(a => [a.id, a.name])) }

  const comments: CommentForAgent[] = []
  for (const t of threads) {
    const c = t.comment
    const now = c.state === 'open' ? await fileNow(c.file, fileStateDeps) : null
    // What this run was given, for a move in its reply: the file as its holder says it is now.
    if (now) noteGiven(worker.runId, c.id, now.state === 'ready' ? now.fingerprint : null)
    const st = now ? stateAgainst(now, c) : 'unknown'
    const { entries, earlier } = await threadFor(worker, t, names)
    comments.push({
      id: c.id, author: person.get(c.byId ?? '') ?? 'A former member', on: onWords(t), part: c.part, ...(c.removed && { removed: true as const }),
      says: c.says, state: c.state,
      thread: entries, earlier,
      sentAt: t.sends.filter(s => s.conversationId === worker.conversationId).map(s => s.at.toISOString()),
      file: st === 'same' ? 'unchanged' : st === 'changed' ? 'file changed' : st === 'missing' ? 'file missing' : 'unknown',
    })
  }
  return { comments }
}

/** A place's file's fingerprint now, as its site gives it (`file.about`). */
async function placeFingerprintNow(file: Parameters<typeof fileNow>[0]): Promise<string | null | 'missing' | 'unreachable'> {
  const now = await fileNow(file, fileStateDeps)
  return now.state === 'ready' ? now.fingerprint : now.state
}

const callKeyOf = (id: string, words: string, part: unknown) =>
  createHash('sha256').update(JSON.stringify([id, words, part ?? null])).digest('hex')

/** The places the reply's turn read: its run's place, the comment's, and what its work was admitted with. */
async function readPlacesOf(worker: CallingWorker, thread: CommentThread): Promise<string[]> {
  const op = await prisma.operation.findFirst({ where: { conversationId: worker.conversationId, workerSessionId: worker.sessionId, runId: worker.runId }, select: { sourcePlaces: true } })
  return unionPlaces([worker.place], thread.comment.sourcePlace ? [thread.comment.sourcePlace] : [], op?.sourcePlaces ?? [])
}

export async function commentsReplyOp(ctx: CallerContext, args: Args): Promise<CommentToolResult['comments_reply']> {
  const worker = await callingWorker(ctx, args?.runId, 'comments_reply')
  // A reply is posted for the run's person, who must still work in the run's project.
  if (ctx.kind === 'run') await requireRunPersonWorks(ctx, 'comments_reply')
  const words = typeof args.words === 'string' ? args.words.trim() : ''
  if (!words) throw new ControlPlaneError('invalid', 'comments_reply needs your words. Nothing was posted.')
  const thread = await reachable(worker, args.id)
  if (!thread) return { answer: 'not found' }
  const c = thread.comment
  const callKey = callKeyOf(c.id, words, args.part)
  const again = await prisma.commentReply.findUnique({ where: { commentId_runId_callKey: { commentId: c.id, runId: worker.runId, callKey } }, select: REPLY_SELECT })
  if (again) {
    const moved = openReply(again).movedFrom
    if (moved && c.fileFingerprint) return moved.removed ? { answer: 'replied and unpinned', fingerprint: c.fileFingerprint } : { answer: 'replied and moved', part: c.part, fingerprint: c.fileFingerprint }
    return { answer: 'replied' }
  }
  if (c.state !== 'open') return { answer: 'resolved' }
  if (words.length > COMMENT_CAPS.agentReply || thread.replies.length >= COMMENT_CAPS.repliesPerThread) return { answer: 'too long' }

  let move: { part: typeof c.part; fingerprint: string; removed?: true } | null = null
  if (isRemovedPart(args.part)) {
    const checked = await checkRemoval(c.file, c.part, {
      shownBy: artefactId => shownBy(worker.runId, artefactId),
      given: () => givenTo(worker.runId, c.id),
      placeFingerprint: placeFingerprintNow,
      artefactText: (artefactId, path) => publishedText(artefactId, path),
    })
    if (!checked.ok) return { answer: 'part refused', reason: checked.reason }
    move = { part: c.part, fingerprint: checked.fingerprint, removed: true }
  } else if (args.part !== undefined && args.part !== null) {
    const target = readPartTarget(args.part)
    if (!target) return { answer: 'part refused', reason: 'not a part of this file' }
    const checked = await checkMove(c.file, target, {
      shownBy: artefactId => shownBy(worker.runId, artefactId),
      given: () => givenTo(worker.runId, c.id),
      quotePlace: quoteOnSite,
      artefactText: (artefactId, path) => publishedText(artefactId, path),
    })
    if (!checked.ok) return { answer: 'part refused', reason: checked.reason }
    move = { part: checked.part, fingerprint: checked.fingerprint }
  }

  const readPlaces = await readPlacesOf(worker, thread)
  const at = new Date()
  const answer = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const locked = await tx.$queryRaw<{ state: string; revision: number }[]>`SELECT state, revision FROM "Comment" WHERE id = ${c.id} FOR UPDATE`
    if (!locked[0]) return 'not found' as const
    if (locked[0].state !== 'open') return 'resolved' as const
    if ((await tx.commentReply.count({ where: { commentId: c.id } })) >= COMMENT_CAPS.repliesPerThread) return 'too long' as const
    // A move only from the part as this call saw it: another move meanwhile leaves this one to the next turn.
    if (move && locked[0].revision !== c.revision) return 'moved meanwhile' as const
    await tx.commentReply.create({
      data: {
        id: newCommentId(at), commentId: c.id, byAgentId: worker.agentId, at, says: sealWords(words),
        writtenInConversationId: worker.conversationId, writtenInChannelId: worker.channelId, readPlaces,
        runId: worker.runId, callKey,
        ...(move && { movedFrom: sealMovedFrom({ part: c.part, fingerprint: c.fileFingerprint, ...(move.removed && { removed: true as const }) }) }),
      },
    })
    await tx.comment.update({
      where: { id: c.id },
      data: {
        revision: { increment: 1 },
        ...(move && { part: move.removed ? sealRemovedPart(move.part) : sealPart(move.part), fileFingerprint: move.fingerprint, fileVersion: null, versions: Prisma.DbNull }),
      },
    })
    return 'ok' as const
  }).catch((err: unknown) => {
    // The same call at the same moment: the first one's reply stands.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return 'same call' as const
    throw err
  })
  if (answer === 'same call') return { answer: 'replied' }
  if (answer === 'moved meanwhile') return { answer: 'part refused', reason: 'the comment was moved by another reply meanwhile; reply again without the part, or list the comments again' }
  if (answer !== 'ok') return { answer }
  // A later move in this run must follow a later change of the file.
  if (move) noteGiven(worker.runId, c.id, move.fingerprint, Date.now(), true)
  emitCommentChange([...tiedConversations(thread)], c.id, move ? 'moved' : 'replied', at)
  if (move?.removed) return { answer: 'replied and unpinned', fingerprint: move.fingerprint }
  return move ? { answer: 'replied and moved', part: move.part, fingerprint: move.fingerprint } : { answer: 'replied' }
}

export const COMMENT_TOOL_OPERATIONS = {
  comments_list: commentsListOp,
  comments_reply: commentsReplyOp,
} as const
