/**
 * Reading a moved part's quote from the file (the unit's comments spec, *the agent's side*, section 3, check 4, and
 * security rule 8): the agent says only where the part now is; its text is read here from the file's content as the
 * file's holder read it, never taken from the agent. Pure: the site runs it on bytes it read through its checked read,
 * and hq on an artefact's published file it read from its own store.
 *
 * - `lines`, `block`: those lines' text; the lines must exist.
 * - `path`: the value at that path of the JSON document (`orders[3].total`, `a.b`, `["a key"]`).
 * - `cell`: a table's header names the column; the row counts from 1 after the header.
 * - `node`: the name, once it is found in the diagram's source as a word of its own.
 * - `area`: no text; only checked to lie inside (the target's reader already did).
 * - `element`: the one element in the page's body the selector names (pageSelector.ts), its text read from the
 *   page's source as text, never run, with its line.
 * - `text` (a PDF's): never moved, since its text is not read.
 */
import { cutQuote, type CommentPart, type CommentPartTarget } from './commentParts.js'
import { readPageElement } from './pageSelector.js'

/** `element` is deprecated: a page's element is read now, and no site or hq of this version gives it. */
export const PART_QUOTE_REFUSALS = ['not-a-part', 'pdf-text', 'element'] as const
export type PartQuoteRefusal = (typeof PART_QUOTE_REFUSALS)[number]

export type PartQuote = { ok: true; part: CommentPart } | { ok: false; refusal: PartQuoteRefusal }

const refuse = (refusal: PartQuoteRefusal): PartQuote => ({ ok: false, refusal })

function lineList(content: string): string[] {
  const lines = content.split(/\r\n|\n|\r/)
  // A file that ends with a newline has no empty line after it.
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** `a.b[3]["c d"]` → ['a', 'b', 3, 'c d']; null when it does not parse. */
export function jsonPathSteps(path: string): (string | number)[] | null {
  const steps: (string | number)[] = []
  let i = 0
  while (i < path.length) {
    if (path[i] === '.') {
      if (i === 0 || i === path.length - 1) return null
      i += 1
      continue
    }
    if (path[i] === '[') {
      const close = path.indexOf(']', i)
      if (close < 0) return null
      const inner = path.slice(i + 1, close)
      if (/^\d+$/.test(inner)) steps.push(Number(inner))
      else if (/^"(?:[^"\\]|\\.)*"$/.test(inner)) {
        try { steps.push(JSON.parse(inner) as string) } catch { return null }
      } else return null
      i = close + 1
      continue
    }
    const m = /^[^.[\]]+/.exec(path.slice(i))
    if (!m) return null
    steps.push(m[0])
    i += m[0].length
  }
  return steps.length > 0 ? steps : null
}

function valueAt(content: string, path: string): { found: true; value: unknown } | { found: false } {
  const steps = jsonPathSteps(path)
  if (!steps) return { found: false }
  let value: unknown
  try { value = JSON.parse(content) } catch { return { found: false } }
  for (const step of steps) {
    if (typeof step === 'number') {
      if (!Array.isArray(value) || step >= value.length) return { found: false }
      value = value[step]
    } else {
      if (typeof value !== 'object' || value === null || Array.isArray(value) || !Object.prototype.hasOwnProperty.call(value, step)) return { found: false }
      value = (value as Record<string, unknown>)[step]
    }
  }
  return { found: true, value }
}

/** A CSV's rows (RFC 4180 quoting), at most `maxRows`. */
export function csvRows(text: string, maxRows = 1_000_000): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row) }
  return rows
}

function quoteCell(content: string, target: Extract<CommentPartTarget, { kind: 'cell' }>): PartQuote {
  const rows = csvRows(content.replace(/^﻿/, ''))
  const header = rows[0]
  if (!header) return refuse('not-a-part')
  const col = target.column === undefined ? -1 : header.indexOf(target.column)
  if (target.column !== undefined && col < 0) return refuse('not-a-part')
  if (target.row !== undefined && target.row >= rows.length) return refuse('not-a-part')
  const text = target.row !== undefined && col >= 0 ? rows[target.row][col] ?? ''
    : target.row !== undefined ? rows[target.row].join(', ')
    : (target.column as string)
  return { ok: true, part: { ...target, ...cutQuote(text) } }
}

function hasNode(content: string, node: string): boolean {
  const escaped = node.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const word = new RegExp(`(^|[^A-Za-z0-9_-])${escaped}($|[^A-Za-z0-9_-])`)
  return content.split(/\r?\n/).some(line => !line.trim().startsWith('%%') && word.test(line))
}

/** The part at `target` in `content`, its text read from there; or why it cannot be. */
export function quotePart(target: CommentPartTarget, content: string): PartQuote {
  switch (target.kind) {
    case 'lines':
    case 'block': {
      const lines = lineList(content)
      const [from, to] = target.lines
      if (to > lines.length) return refuse('not-a-part')
      return { ok: true, part: { kind: target.kind, lines: [from, to], ...cutQuote(lines.slice(from - 1, to).join('\n')) } }
    }
    case 'path': {
      const at = valueAt(content, target.path)
      if (!at.found) return refuse('not-a-part')
      const q = cutQuote(typeof at.value === 'string' ? at.value : JSON.stringify(at.value) ?? 'null')
      return { ok: true, part: { kind: 'path', path: target.path, value: q.text, ...(q.cut && { cut: true }) } }
    }
    case 'cell':
      return quoteCell(content, target)
    case 'node':
      return hasNode(content, target.node) ? { ok: true, part: { kind: 'node', node: target.node } } : refuse('not-a-part')
    case 'area':
      return { ok: true, part: { kind: 'area', area: target.area } }
    case 'text':
      return refuse('pdf-text')
    case 'element': {
      const read = readPageElement(target.element, content)
      return read.ok ? { ok: true, part: { kind: 'element', element: target.element, ...cutQuote(read.text), line: read.line } } : refuse('not-a-part')
    }
  }
}

/** Whether a part of this kind can be moved at all, before the file is read. */
export function partMoves(kind: CommentPartTarget['kind']): PartQuoteRefusal | null {
  return kind === 'text' ? 'pdf-text' : null
}
