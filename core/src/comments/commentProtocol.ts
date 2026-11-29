/**
 * The site's side of an agent's move (the unit's comments spec, *the agent's side*, section 3, check 4; site protocol
 * 1.3), on the control channel: hq names a place's file and where the agent says the part now is; the site reads the
 * file through the same checked read as every file it serves (`openSiteFile`: no link, no second hard link, inside
 * the place), reads the part's text from it (`quotePart`), and answers the part with its text and the file's
 * fingerprint at that read. Only that text crosses, never the file.
 *
 * A file larger than `PART_QUOTE_MAX_BYTES` is not read (`too-large`). A site before 1.3 answers `unknown_method`,
 * and hq then refuses the move ("the site cannot read the file right now").
 */
import type { PlaceFileRef } from '../files/refs.js'
import type { CommentPart, CommentPartTarget } from './commentParts.js'
import type { PartQuoteRefusal } from './commentQuote.js'

export const FILE_QUOTE_PART_METHOD = 'file.quotePart'

/** The most of a file the site reads to quote a part, and to fingerprint a file in `file.about`. */
export const PART_QUOTE_MAX_BYTES = 16 * 1024 * 1024

export type FileQuotePartParams = { file: PlaceFileRef; part: CommentPartTarget }

export type FileQuotePartRefusal = 'not-found' | 'not-a-file' | 'linked' | 'too-large' | 'not-text' | PartQuoteRefusal

export type FileQuotePartResult =
  | { ok: true; part: CommentPart; fingerprint: string }
  | { ok: false; refusal: FileQuotePartRefusal }
