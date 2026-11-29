/**
 * Marking a place's file missing (the unit's comments spec, section 5, *Clearing*): hq cannot see a file deleted
 * inside a place, so when its site answers that it is gone, hq notes when it first learned so (`missingSince`), and
 * clears the mark once the file is back. A site that does not answer changes nothing. An artefact's or attachment's
 * comments go with that record's row instead, so they are never marked.
 */
import { prisma } from 'wasp/server'
import { isPlaceTarget } from '@agenthix/core'
import { readOnlyNow } from '../server/readOnly'
import type { FileNow } from './fileState'
import type { CommentRow } from './records'

export async function noteMissing(comments: readonly CommentRow[], now: FileNow, at: Date = new Date()): Promise<void> {
  const place = comments.filter(c => isPlaceTarget(c.file) && c.state === 'open')
  // While hq is read-only (moving machines) its queries change nothing: the mark waits for the next read.
  if (place.length === 0 || now.state === 'unreachable' || readOnlyNow()) return
  const ids = place.map(c => c.id)
  if (now.state === 'missing') {
    await prisma.comment.updateMany({ where: { id: { in: ids }, missingSince: null }, data: { missingSince: at } })
    for (const c of place) c.missingSince ??= at
  } else {
    await prisma.comment.updateMany({ where: { id: { in: ids }, missingSince: { not: null } }, data: { missingSince: null } })
    for (const c of place) c.missingSince = null
  }
}
