/**
 * `file.quotePart` (site protocol 1.3; the unit's comments spec, *the agent's side*, section 3, check 4, and security
 * rules 8 and 15): for an agent's move of a comment, the part's text read from a place's file, never from the agent.
 * The file is opened exactly as `files.serve` opens it (`openSiteFile`: confined to its place, no link, no second hard
 * link), read whole from that descriptor up to `PART_QUOTE_MAX_BYTES`, and the part is read from that content as text
 * (`quotePart`), never run; the answer is the part with its text and the fingerprint of the content it was read from.
 */
import {
  FILE_QUOTE_PART_METHOD, LocationFileError, readFileRef, readPartTarget,
  type FileQuotePartResult, type PlaceFileRef,
} from '@agenthix/core'
import { quotePart } from '@agenthix/core'
import { openSiteFile } from './openSiteFile'
import { fingerprintOf, readWhole } from './fileFingerprint'

function readParams(params: unknown): { file: PlaceFileRef; part: NonNullable<ReturnType<typeof readPartTarget>> } {
  const p = params as { file?: unknown; part?: unknown } | null
  const file = readFileRef(p?.file)
  const part = readPartTarget(p?.part)
  if (!file || file.space !== 'place' || file.commit !== undefined || !part) {
    throw new LocationFileError('invalid', `${FILE_QUOTE_PART_METHOD} needs a place's file and a part`)
  }
  return { file, part }
}

export async function fileQuotePart(params: unknown): Promise<FileQuotePartResult> {
  const { file, part } = readParams(params)
  const opened = await openSiteFile(file, FILE_QUOTE_PART_METHOD)
  if (!opened.ok) return opened
  try {
    const bytes = await readWhole(opened.handle, opened.stat.size)
    if (!bytes) return { ok: false, refusal: 'too-large' }
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      // An area of an image has no text to read: only its bounds, already checked.
      if (part.kind !== 'area') return { ok: false, refusal: 'not-text' }
      text = ''
    }
    const quote = quotePart(part, text)
    return quote.ok ? { ok: true, part: quote.part, fingerprint: fingerprintOf(bytes) } : { ok: false, refusal: quote.refusal }
  } catch (err) {
    throw new LocationFileError('failed', `${FILE_QUOTE_PART_METHOD} could not read the file (${(err as NodeJS.ErrnoException | null)?.code ?? 'unknown'})`)
  } finally {
    await opened.handle.close().catch(() => {})
  }
}
