/**
 * A comment's part, by renderer (the unit's comments spec, *the part and re-finding it*, section 1): which part of a
 * file a comment points at, in the renderer's own terms. `readCommentPart` takes only the fields of the part's kind,
 * within the caps, and cuts a quote that is too long (marking it `cut`); anything else is no part. A part always
 * comes from a person's pick, or from an agent's move whose text the file's site read (commentQuote.ts).
 */
import { COMMENT_CAPS } from './commentRecord.js'
import { chooseFileKind, type FileKind } from '../files/kind.js'

export const COMMENT_PART_KINDS = ['element', 'lines', 'block', 'path', 'cell', 'node', 'text', 'area'] as const
export type CommentPartKind = (typeof COMMENT_PART_KINDS)[number]

/**
 * The parts each kind of file's renderer can point at (the unit's comments spec, *the part and re-finding it*, section
 * 1): the same as each renderer's `comments.parts` in the ui's registry, which a ui test holds it to. A move by an
 * agent must be to one of these (*the agent's side*, section 3, check 2), so its pin can be drawn.
 */
export const COMMENT_PARTS_BY_KIND: Readonly<Record<FileKind, readonly CommentPartKind[]>> = {
  markdown: ['block', 'lines'],
  text: ['lines'],
  code: ['lines'],
  json: ['path'],
  csv: ['cell'],
  image: ['area'],
  pdf: ['area'],
  none: [],
  page: ['element', 'area'],
  diagram: ['node'],
}

/**
 * The kind of a comment's file by its name, as its view draws it: `entry` for an artefact's entry file (an `.html`
 * entry is a page). The name alone decides here; a text check is the site's, and every kind a name can give is text
 * unless it is an image or a PDF.
 */
export function commentFileKind(path: string, entry: boolean): FileKind {
  return chooseFileKind(path, true, { entry }).kind
}

/** `cut`: the quote was longer than `COMMENT_CAPS.quote` and was cut there. */
type Quoted = { text: string; cut?: true }

export type CommentPart =
  | ({ kind: 'element'; element: string; near?: [number, number]; line?: number } & Quoted)
  | ({ kind: 'lines'; lines: [number, number] } & Quoted)
  | ({ kind: 'block'; lines: [number, number] } & Quoted)
  | { kind: 'path'; path: string; value: string; cut?: true }
  | ({ kind: 'cell'; row?: number; column?: string } & Quoted)
  | { kind: 'node'; node: string }
  | ({ kind: 'text'; page: number } & Quoted)
  /** Left, top, width, height, each a fraction of the image (or of the PDF's page). */
  | { kind: 'area'; area: [number, number, number, number]; page?: number }

/** Where an agent says a part now is: the part with no text, which the file's site reads. */
export type CommentPartTarget =
  | { kind: 'element'; element: string }
  | { kind: 'lines' | 'block'; lines: [number, number] }
  | { kind: 'path'; path: string }
  | { kind: 'cell'; row?: number; column?: string }
  | { kind: 'node'; node: string }
  | { kind: 'text'; page: number }
  | { kind: 'area'; area: [number, number, number, number] }

const SELECTOR_MAX = 1000
const NAME_MAX = 500
const LINE_MAX = 10_000_000

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const name = (v: unknown, max = NAME_MAX): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !v.includes('\0')
const whole = (v: unknown, min = 1): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= LINE_MAX
const fraction = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1

/** The quote within the cap, marked when it was cut. */
export function cutQuote(text: string): Quoted {
  const clean = text.replace(/\0/g, '')
  return clean.length > COMMENT_CAPS.quote ? { text: clean.slice(0, COMMENT_CAPS.quote), cut: true } : { text: clean }
}

function readLines(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2 || !whole(v[0]) || !whole(v[1]) || v[1] < v[0]) return null
  return [v[0], v[1]]
}

export function readArea(v: unknown): [number, number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every(fraction)) return null
  const [l, t, w, h] = v as number[]
  if (w <= 0 || h <= 0 || l + w > 1 + 1e-9 || t + h > 1 + 1e-9) return null
  return [l, t, w, h]
}

function quoteOf(v: Record<string, unknown>, required = true): Quoted | null {
  if (typeof v.text !== 'string') return required ? null : { text: '' }
  return cutQuote(v.text)
}

/** The target of a part, as an agent gives it: where only, any text it gave ignored. Null when it is none. */
export function readPartTarget(v: unknown): CommentPartTarget | null {
  if (!record(v)) return null
  switch (v.kind) {
    case 'element':
      return name(v.element, SELECTOR_MAX) ? { kind: 'element', element: v.element } : null
    case 'lines':
    case 'block': {
      const lines = readLines(v.lines)
      return lines ? { kind: v.kind, lines } : null
    }
    case 'path':
      return name(v.path, NAME_MAX) ? { kind: 'path', path: v.path } : null
    case 'cell': {
      const row = v.row === undefined || v.row === null ? undefined : v.row
      const column = v.column === undefined || v.column === null ? undefined : v.column
      if ((row !== undefined && !whole(row)) || (column !== undefined && !name(column)) || (row === undefined && column === undefined)) return null
      return { kind: 'cell', ...(row !== undefined && { row: row as number }), ...(column !== undefined && { column: column as string }) }
    }
    case 'node':
      return name(v.node) ? { kind: 'node', node: v.node } : null
    case 'text':
      return whole(v.page) ? { kind: 'text', page: v.page } : null
    case 'area': {
      const area = readArea(v.area)
      return area ? { kind: 'area', area } : null
    }
    default:
      return null
  }
}

/** A part as a person's pick reports it, with only its kind's fields, within the caps; null when it is none. */
export function readCommentPart(v: unknown): CommentPart | null {
  const target = readPartTarget(v)
  if (!target || !record(v)) return null
  switch (target.kind) {
    case 'element': {
      const quote = quoteOf(v)
      if (!quote) return null
      const near = Array.isArray(v.near) && v.near.length === 2 && v.near.every(n => typeof n === 'number' && Number.isFinite(n))
        ? [v.near[0] as number, v.near[1] as number] as [number, number] : undefined
      const line = whole(v.line) ? v.line : undefined
      return { ...target, ...quote, ...(near && { near }), ...(line !== undefined && { line }) }
    }
    case 'lines':
    case 'block':
    case 'cell':
    case 'text': {
      const quote = quoteOf(v)
      return quote ? { ...target, ...quote } : null
    }
    case 'path': {
      if (typeof v.value !== 'string') return null
      const q = cutQuote(v.value)
      return { ...target, value: q.text, ...(q.cut && { cut: true }) }
    }
    case 'node':
      return target
    case 'area': {
      const page = v.page === undefined ? undefined : whole(v.page) ? v.page : null
      if (page === null) return null
      return { ...target, ...(page !== undefined && { page }) }
    }
  }
}

/**
 * An agent's reply saying its change removed the part (`{"kind":"removed"}` as `comments_reply`'s part): the comment
 * keeps the part it had, marked removed, and reads *Unpinned* at once. Not a part of a file: no renderer points at it.
 */
export const REMOVED_PART_KIND = 'removed'
export const isRemovedPart = (v: unknown): v is { kind: typeof REMOVED_PART_KIND } => record(v) && v.kind === REMOVED_PART_KIND

/** The part's words, as a turn and a list name it: "lines 14–14", "the cell price of row 40". */
export function describePart(p: CommentPart | CommentPartTarget): string {
  switch (p.kind) {
    case 'element': return `the element ${p.element}`
    case 'lines': return `lines ${p.lines[0]}–${p.lines[1]}`
    case 'block': return `block, lines ${p.lines[0]}–${p.lines[1]}`
    case 'path': return `the value at ${p.path}`
    case 'cell':
      return p.row !== undefined && p.column !== undefined ? `the cell ${p.column} of row ${p.row}`
        : p.row !== undefined ? `row ${p.row}` : `the column ${p.column}`
    case 'node': return `the box ${p.node}`
    case 'text': return `text on page ${p.page}`
    case 'area': return 'page' in p && p.page ? `an area on page ${p.page}` : 'an area'
  }
}

/** The part's quoted text, if it has one. */
export function quoteOfPart(p: CommentPart): string | null {
  if (p.kind === 'path') return p.value
  if (p.kind === 'node') return p.node
  if (p.kind === 'area') return null
  return p.text
}
