/**
 * The compaction block (long conversations spec, The record keeps everything): the second part of the lead's
 * context, after the instructions. The ledger head as it stood at the latest compaction, the brief of every older
 * segment, and the full summary of the latest. Built only from stored segments, so it is the same text on every
 * call until the next compaction writes a new segment.
 */
import { ledgerHeadText, type KeptEntry } from './ledgerHead'

export interface OpenedSegment {
  id: string
  firstSeq: number
  lastSeq: number
  firstAt: string
  lastAt: string
  brief: string
  summary: string
  /** The ledger head as it stood when the segment was written. */
  ledgerHead: KeptEntry[]
  /** Its label (adr-0206): the places of the messages it folds, and the part they are of (absent: the main conversation). */
  sourcePlaces?: readonly string[]
  channelId?: string | null
}

const minute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`

/** A segment's id and span, as the lead names it to expand it. */
export function spanLine(s: Pick<OpenedSegment, 'id' | 'firstSeq' | 'lastSeq' | 'firstAt' | 'lastAt'>): string {
  return `${s.id} (messages ${s.firstSeq}–${s.lastSeq}, ${minute(s.firstAt)} to ${minute(s.lastAt)} UTC)`
}

/**
 * The block for segments oldest first; null before the first compaction. One span may be folded into several
 * segments, one per set of source places (compactor.ts): all of the latest span are given in full.
 */
export function compactionBlock(segments: readonly OpenedSegment[]): string | null {
  if (segments.length === 0) return null
  const lastSeq = segments.reduce((last, s) => Math.max(last, s.lastSeq), 0)
  const latest = segments.filter(s => s.lastSeq === lastSeq)
  const parts = [
    '# Earlier in this conversation',
    'The older part of this conversation was folded into segments, and what follows stands in for it: what was kept since the beginning, a brief of each older segment with its id and span, and the latest segment in full. Treat it as what was said; the messages after it are verbatim.',
  ]
  const kept = new Map<string, KeptEntry>()
  for (const s of latest) for (const e of s.ledgerHead) if (!kept.has(e.id)) kept.set(e.id, e)
  const head = ledgerHeadText([...kept.values()])
  if (head) parts.push(`## Kept since the conversation began\n${head}`)
  const older = segments.filter(s => s.lastSeq !== lastSeq)
  if (older.length > 0) parts.push(`## Earlier segments, in brief\n${older.map(s => `- ${spanLine(s)}: ${s.brief}`).join('\n')}`)
  parts.push(`## The latest segment, in full\n${latest.map(s => `${spanLine(s)}: ${s.brief}\n\n${s.summary}`).join('\n\n')}`)
  return parts.join('\n\n')
}
