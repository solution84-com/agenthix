/**
 * Clearing comments (the unit's comments spec, section 5, *Clearing*), by hq's daily job:
 *
 * - **A resolved comment** is removed for good 30 days after it was resolved.
 * - **A comment on a place's file marked missing** is asked about again; one whose file the site confirms is still
 *   gone 30 days after it was first found missing is removed; one whose file is back has its mark cleared; a site
 *   that does not answer removes nothing. (The spec's section 5 says "within a day" and its *What it changes* and the
 *   part file say 30 days; the longer is kept, so a file restored within 30 days brings its pins back.)
 *
 * A comment on an artefact or an attachment goes with that record's row, and one in a deleted place with the place
 * (`conversationRecordErasure`): the database takes those. A message's own copy goes only with its message.
 */
import { prisma } from 'wasp/server'
import { COMMENT_CLEARED_AFTER_MS, readCommentTarget, type CommentTarget } from '@agenthix/core'
import { Logger } from '../server/utils/logger'
import { fileNow, fileStateDeps, type FileNow } from './fileState'

const logger = new Logger('Comments')
const BATCH = 500

export type CommentClearingDeps = {
  deleteResolvedBefore(before: Date): Promise<number>
  missingBefore(before: Date): Promise<{ id: string; file: unknown }[]>
  fileNow(file: CommentTarget): Promise<FileNow>
  remove(id: string, before: Date): Promise<boolean>
  clearMark(id: string): Promise<void>
}

export const prismaCommentClearingDeps: CommentClearingDeps = {
  async deleteResolvedBefore(before) {
    return (await prisma.comment.deleteMany({ where: { state: 'resolved', resolvedAt: { lte: before } } })).count
  },
  missingBefore: before => prisma.comment.findMany({ where: { missingSince: { lte: before } }, select: { id: true, file: true }, take: BATCH }),
  fileNow: file => fileNow(file, fileStateDeps),
  async remove(id, before) {
    return (await prisma.comment.deleteMany({ where: { id, missingSince: { lte: before } } })).count === 1
  },
  async clearMark(id) {
    await prisma.comment.updateMany({ where: { id }, data: { missingSince: null } })
  },
}

/** One day's run; answers how many comments were removed. */
export async function clearComments(now: Date = new Date(), deps: CommentClearingDeps = prismaCommentClearingDeps): Promise<number> {
  const before = new Date(now.getTime() - COMMENT_CLEARED_AFTER_MS)
  let removed = await deps.deleteResolvedBefore(before)
  for (const row of await deps.missingBefore(before)) {
    const file = readCommentTarget(row.file)
    if (!file || !('loc' in file)) continue
    const state = await deps.fileNow(file)
    if (state.state === 'missing') removed += (await deps.remove(row.id, before)) ? 1 : 0
    else if (state.state === 'ready') await deps.clearMark(row.id)
  }
  return removed
}

let timer: NodeJS.Timeout | null = null

export function startCommentClearing(intervalMs = 24 * 60 * 60 * 1000): void {
  if (timer) return
  let running = false
  const run = () => {
    if (running) return
    running = true
    clearComments()
      .then(n => { if (n > 0) logger.info(`removed ${n} comment(s) resolved, or with their file gone, 30 days ago`) })
      .catch(err => logger.warn(`clearing comments failed: ${err instanceof Error ? err.message : String(err)}`))
      .finally(() => { running = false })
  }
  run()
  timer = setInterval(run, intervalMs)
  timer.unref?.()
}
