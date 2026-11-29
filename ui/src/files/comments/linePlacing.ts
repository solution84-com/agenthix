import { quotePart, type CommentPart } from '@agenthix/core'
import type { CommentPlacing } from './CommentLayer'
import { locatePart } from './locate'

/** The attribute a line-drawn renderer puts on each drawn row: the file's line it shows (a cut long line keeps it). */
export const LINE_ATTR = 'data-line'
/** A Markdown block's source lines, `12-14`, put on the block by the caller's Markdown drawing. */
export const BLOCK_ATTR = 'data-src-lines'

function rowsOf(root: Element, [from, to]: [number, number]): Element[] {
  return [...root.querySelectorAll(`[${LINE_ATTR}]`)].filter(e => {
    const n = Number(e.getAttribute(LINE_ATTR))
    return n >= from && n <= to
  })
}

const lineOf = (e: Element): number | null => {
  const row = e.closest(`[${LINE_ATTR}]`)
  const n = row ? Number(row.getAttribute(LINE_ATTR)) : NaN
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

/**
 * Code and text: a line, or a run of lines dragged from one to another, picked by its rows; the quote is the lines'
 * text from the file, read as the file's site would read it (core's `quotePart`).
 */
export function linePlacing(content: string): CommentPlacing {
  return {
    place(part, fileState, root) {
      if (part.kind !== 'lines' && part.kind !== 'block') return null
      const found = locatePart(part, content, fileState)
      if (!found || found.kind !== 'lines') return null
      return rowsOf(root, found.lines)
    },
    pick(from, to) {
      const a = lineOf(from)
      const b = lineOf(to)
      if (a === null || b === null) return null
      const quoted = quotePart({ kind: 'lines', lines: [Math.min(a, b), Math.max(a, b)] }, content)
      return quoted.ok ? quoted.part : null
    },
  }
}

function blockLines(e: Element): [number, number] | null {
  const m = /^(\d+)-(\d+)$/.exec(e.getAttribute(BLOCK_ATTR) ?? '')
  return m ? [Number(m[1]), Number(m[2])] : null
}

/**
 * Markdown read as a page: a block (heading, paragraph, list item, table row) picked by a press on it, or several
 * by a drag; the quote is its source lines. A stored block is drawn on the drawn block that holds its first line.
 */
export function blockPlacing(content: string): CommentPlacing {
  return {
    place(part, fileState, root) {
      if (part.kind !== 'block' && part.kind !== 'lines') return null
      const found = locatePart(part, content, fileState)
      if (!found || found.kind !== 'lines') return null
      const [from, to] = found.lines
      const blocks = [...root.querySelectorAll(`[${BLOCK_ATTR}]`)]
      const exact = blocks.filter(b => {
        const l = blockLines(b)
        return l !== null && l[0] >= from && l[1] <= to
      })
      // The innermost blocks only: a list item inside its list is drawn once.
      const inner = exact.filter(b => !exact.some(o => o !== b && b.contains(o)))
      if (inner.length > 0) return inner
      const holding = blocks.filter(b => {
        const l = blockLines(b)
        return l !== null && l[0] <= from && l[1] >= from
      })
      return holding.filter(b => !holding.some(o => o !== b && b.contains(o)))
    },
    pick(from, to): CommentPart | null {
      const a = from.closest(`[${BLOCK_ATTR}]`)
      const b = to.closest(`[${BLOCK_ATTR}]`)
      const la = a && blockLines(a)
      const lb = b && blockLines(b)
      if (!la || !lb) return null
      const quoted = quotePart({ kind: 'block', lines: [Math.min(la[0], lb[0]), Math.max(la[1], lb[1])] }, content)
      return quoted.ok ? quoted.part : null
    },
  }
}
