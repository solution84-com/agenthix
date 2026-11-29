/**
 * Checking an agent's move (the unit's comments spec, *the agent's side*, section 3; security rules 7 and 8): the
 * part is in the same file the comment is on, the file changed during this run (against the fingerprint recorded when
 * the run was given the comment), an artefact was published by this run, an attachment never moves, and the quote is
 * read from the file by its holder, never taken from the agent: a place's file by its site's checked read
 * (`file.quotePart`), an artefact's published file from hq's own store (a page's element from its source, as text). The fingerprint stored is the one that read
 * gave.
 */
import {
  COMMENT_PARTS_BY_KIND, FILE_QUOTE_PART_METHOD, PART_QUOTE_MAX_BYTES, commentFileKind, cutQuote, fingerprintOfHex, isArtefactTarget,
  isPlaceTarget, partMoves, quotePart, readPageElement,
  type CommentPart, type PageElementRead, type CommentPartTarget, type CommentTarget, type FileKind, type FileQuotePartResult, type PartQuoteRefusal,
} from '@agenthix/core'
import { prisma } from 'wasp/server'
import { siteChannelRegistry } from '../sites/channel'
import { siteFor } from '../files/openFileDeps'
import { conversationContentStore, filesOf, sha256Hex, type ContentStore } from '../artefacts/content'
import { contentItem } from '../artefacts/content'

export const MOVE_REFUSALS = {
  unchanged: 'the file has not changed since you received the comment',
  publish: 'publish the artefact first',
  attachment: 'an attachment never changes',
  notPart: 'not a part of this file',
  pdf: "a PDF's text is not moved; leave the part out",
  elementSelector: 'give the element as a CSS selector of tags, #id, .class, [attribute], :nth-of-type(n) or :nth-child(n), joined by a space or >',
  elementNone: 'no element in the page matches that selector',
  elementMany: 'that selector matches more than one element of the page; give one that matches only the part',
  elementOutside: "that element is not in the page's body, so it can have no pin",
  elementTooLarge: 'the page is too large to read the element from; leave the part out',
  site: 'the site cannot read the file right now',
  notListed: 'list the comments with comments_list in this run before you change the file, then reply with the part',
  stillThere: 'that element is still in the page with the same text, so the part was not removed; give where it is now, or leave the part out',
  fileGone: 'the file is gone, so the comment already has no pin; leave the part out',
} as const

export type MoveCheck = { ok: true; part: CommentPart; fingerprint: string } | { ok: false; reason: string }

const KIND_LABELS: Record<FileKind, string> = {
  markdown: 'Markdown', text: 'text', code: 'code', json: 'JSON', csv: 'a table', image: 'an image', pdf: 'a PDF',
  none: 'nothing', page: 'a page', diagram: 'a diagram',
}

/**
 * What a move on a file of this kind may be to: the parts its view points at that can be moved. A PDF's area is not
 * among them: a moved part names no page (`readPartTarget`), and a PDF's pin needs one.
 */
const movableOn = (kind: FileKind) => (kind === 'pdf' ? [] : COMMENT_PARTS_BY_KIND[kind].filter(k => !partMoves(k)))

/**
 * A part the file's view cannot point at (check 2): its pin could never be drawn, and its quote would be the file's
 * source rather than what people see (a page's HTML, quoted as lines). The words name what this file takes.
 */
export function wrongKindWords(kind: FileKind): string {
  const movable = movableOn(kind).map(k => `"${k}"`)
  if (movable.length === 0) return `this file is drawn as ${KIND_LABELS[kind]}, where a comment cannot be moved; leave the part out`
  return `this file is drawn as ${KIND_LABELS[kind]}, where a comment can be moved only to a part of kind ${movable.join(' or ')}; give that, or leave the part out`
}

const fits = (kind: FileKind, target: CommentPartTarget) => movableOn(kind).includes(target.kind)

// `element` is no longer given (it is deprecated in core); a site that still gave it could not read the part.
const refusalWords = (r: PartQuoteRefusal): string => (r === 'pdf-text' ? MOVE_REFUSALS.pdf : MOVE_REFUSALS.notPart)

const ELEMENT_WORDS: Record<Exclude<PageElementRead, { ok: true }>['reason'], string> = {
  selector: MOVE_REFUSALS.elementSelector, none: MOVE_REFUSALS.elementNone, many: MOVE_REFUSALS.elementMany,
  outside: MOVE_REFUSALS.elementOutside, 'too-large': MOVE_REFUSALS.elementTooLarge,
}

/**
 * The part's quote from a published file: an element from the page's source as text (core's `readPageElement`, which
 * never runs the page), with words saying why one cannot be read; any other kind by `quotePart`.
 */
function quotePublished(target: CommentPartTarget, text: string): { ok: true; part: CommentPart } | { ok: false; reason: string } {
  if (target.kind === 'element') {
    const read = readPageElement(target.element, text)
    return read.ok ? { ok: true, part: { kind: 'element', element: target.element, ...cutQuote(read.text), line: read.line } } : { ok: false, reason: ELEMENT_WORDS[read.reason] }
  }
  const quote = quotePart(target, text)
  return quote.ok ? quote : { ok: false, reason: refusalWords(quote.refusal) }
}

export interface MoveDeps {
  /** The run published this artefact. */
  shownBy(artefactId: string): boolean
  /** The fingerprint the run was given the comment at; undefined when it never was. */
  given(): string | null | undefined
  quotePlace(file: Extract<CommentTarget, { loc: unknown }>, target: CommentPartTarget): Promise<FileQuotePartResult | 'unreachable'>
  /** The artefact's published file as text, and its entry file, which decides whether it is drawn as a page. */
  artefactText(artefactId: string, path: string): Promise<{ text: string; fingerprint: string; entry: string } | 'missing'>
}

export async function checkMove(file: CommentTarget, target: CommentPartTarget, deps: MoveDeps): Promise<MoveCheck> {
  if ('attachment' in file) return { ok: false, reason: MOVE_REFUSALS.attachment }
  const early = partMoves(target.kind)
  if (early) return { ok: false, reason: refusalWords(early) }
  const given = deps.given()
  if (given === undefined) return { ok: false, reason: MOVE_REFUSALS.notListed }

  if (isArtefactTarget(file)) {
    if (!deps.shownBy(file.artefact)) return { ok: false, reason: MOVE_REFUSALS.publish }
    const now = await deps.artefactText(file.artefact, file.path)
    if (now === 'missing') return { ok: false, reason: MOVE_REFUSALS.notPart }
    const kind = commentFileKind(file.path, file.path === now.entry)
    if (!fits(kind, target)) return { ok: false, reason: wrongKindWords(kind) }
    if (given !== null && now.fingerprint === given) return { ok: false, reason: MOVE_REFUSALS.unchanged }
    const quote = quotePublished(target, now.text)
    return quote.ok ? { ok: true, part: quote.part, fingerprint: now.fingerprint } : quote
  }
  if (!isPlaceTarget(file)) return { ok: false, reason: MOVE_REFUSALS.notPart }
  const kind = commentFileKind(file.path, false)
  if (!fits(kind, target)) return { ok: false, reason: wrongKindWords(kind) }
  // Without a fingerprint when it was given, hq cannot tell the file changed: the site was too old to give one.
  if (given === null) return { ok: false, reason: MOVE_REFUSALS.site }
  const answer = await deps.quotePlace(file, target)
  if (answer === 'unreachable') return { ok: false, reason: MOVE_REFUSALS.site }
  if (!answer.ok) {
    const r = answer.refusal
    if (r === 'not-a-part' || r === 'pdf-text' || r === 'element') return { ok: false, reason: refusalWords(r) }
    if (r === 'not-found' || r === 'not-a-file' || r === 'not-text') return { ok: false, reason: MOVE_REFUSALS.notPart }
    return { ok: false, reason: MOVE_REFUSALS.site }
  }
  if (answer.fingerprint === given) return { ok: false, reason: MOVE_REFUSALS.unchanged }
  return { ok: true, part: answer.part, fingerprint: answer.fingerprint }
}

export type RemovalCheck = { ok: true; fingerprint: string } | { ok: false; reason: string }

export interface RemovalDeps extends Omit<MoveDeps, 'quotePlace'> {
  /** A place's file's fingerprint now, from its site: null when it gives none. */
  placeFingerprint(file: Extract<CommentTarget, { loc: unknown }>): Promise<string | null | 'missing' | 'unreachable'>
}

/**
 * An agent's reply saying its change removed the part (`{"kind":"removed"}`): the checks of a move but the quote,
 * since there is nothing to quote. The run was given the comment, the file changed since (so the claim follows a
 * change it made), an artefact was published by this run, an attachment never changes, and a PDF's comment is not
 * moved. On a page hq can read, an element still there with the same text is refused: it was not removed.
 */
export async function checkRemoval(file: CommentTarget, part: CommentPart, deps: RemovalDeps): Promise<RemovalCheck> {
  if ('attachment' in file) return { ok: false, reason: MOVE_REFUSALS.attachment }
  const given = deps.given()
  if (given === undefined) return { ok: false, reason: MOVE_REFUSALS.notListed }

  if (isArtefactTarget(file)) {
    if (!deps.shownBy(file.artefact)) return { ok: false, reason: MOVE_REFUSALS.publish }
    const now = await deps.artefactText(file.artefact, file.path)
    if (now === 'missing') return { ok: false, reason: MOVE_REFUSALS.fileGone }
    const kind = commentFileKind(file.path, file.path === now.entry)
    if (movableOn(kind).length === 0) return { ok: false, reason: wrongKindWords(kind) }
    if (given !== null && now.fingerprint === given) return { ok: false, reason: MOVE_REFUSALS.unchanged }
    if (part.kind === 'element' && part.text.trim()) {
      const read = readPageElement(part.element, now.text)
      const same = (a: string) => a.replace(/\s+/g, ' ').trim()
      if (read.ok && same(read.text) === same(part.text)) return { ok: false, reason: MOVE_REFUSALS.stillThere }
    }
    return { ok: true, fingerprint: now.fingerprint }
  }
  if (!isPlaceTarget(file)) return { ok: false, reason: MOVE_REFUSALS.notPart }
  const kind = commentFileKind(file.path, false)
  if (movableOn(kind).length === 0) return { ok: false, reason: wrongKindWords(kind) }
  if (given === null) return { ok: false, reason: MOVE_REFUSALS.site }
  const now = await deps.placeFingerprint(file)
  if (now === 'missing') return { ok: false, reason: MOVE_REFUSALS.fileGone }
  if (now === 'unreachable' || now === null) return { ok: false, reason: MOVE_REFUSALS.site }
  if (now === given) return { ok: false, reason: MOVE_REFUSALS.unchanged }
  return { ok: true, fingerprint: now }
}

const QUOTE_TIMEOUT_MS = 15_000

/** The site's quote of a place's file; `unreachable` when it cannot answer (or is before 1.3). */
export async function quoteOnSite(file: Extract<CommentTarget, { loc: unknown }>, target: CommentPartTarget): Promise<FileQuotePartResult | 'unreachable'> {
  try {
    const ref = { space: 'place' as const, loc: file.loc, path: file.path }
    const siteId = await siteFor(ref)
    return await siteChannelRegistry.request(siteId, FILE_QUOTE_PART_METHOD, { file: ref, part: target }, QUOTE_TIMEOUT_MS)
  } catch {
    return 'unreachable'
  }
}

/** An artefact's published file as text, checked against its record's hash, with its fingerprint. */
export async function publishedText(artefactId: string, path: string, store: ContentStore = conversationContentStore): Promise<{ text: string; fingerprint: string; entry: string } | 'missing'> {
  const row = await prisma.conversationArtefact.findUnique({ where: { id: artefactId }, select: { conversationId: true, contentId: true, entry: true, files: true, deletedAt: true, removedAt: true } })
  if (!row?.contentId || row.deletedAt || row.removedAt) return 'missing'
  const file = filesOf(row.files).find(f => f.path === path)
  if (!file || file.size > PART_QUOTE_MAX_BYTES) return 'missing'
  const bytes = await store.read(contentItem(row.conversationId, row.contentId), path)
  if (!bytes || sha256Hex(bytes) !== file.sha256) return 'missing'
  return { text: new TextDecoder('utf-8').decode(bytes), fingerprint: fingerprintOfHex(file.sha256), entry: row.entry }
}
