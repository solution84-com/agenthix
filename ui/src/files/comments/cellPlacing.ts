import { csvRows, quotePart, type CommentPart } from '@agenthix/core'
import type { CommentPlacing } from './CommentLayer'
import { locatePart } from './locate'

/** A drawn cell: `<row>,<column>`, the row counted from 1 after the header, as in the file (never as sorted). */
export const CELL_ATTR = 'data-cell'
/** A row's number cell, and a column's header: a press on one picks the whole row, or column. */
export const ROW_HEAD_ATTR = 'data-row-head'
export const COLUMN_HEAD_ATTR = 'data-column-head'

const num = (v: string | null) => {
  const n = Number(v)
  return v !== null && Number.isSafeInteger(n) && n >= 0 ? n : null
}

/**
 * A table (CSV): a cell, a row (its number) or a column (its header), picked by a press; the quote is read from the
 * file as its site would read it (core's `quotePart`). A column is named by its header, so one with no header, or a
 * header another column shares, cannot be picked on its own.
 */
export function cellPlacing(content: string): CommentPlacing {
  const header = csvRows(content.replace(/^﻿/, ''), 1)[0] ?? []
  const named = (c: number): string | null => {
    const name = header[c]
    return name && name.trim() !== '' && header.indexOf(name) === c && header.lastIndexOf(name) === c ? name : null
  }
  return {
    place(part, fileState, root) {
      if (part.kind !== 'cell') return null
      const found = locatePart(part, content, fileState)
      if (!found || found.kind !== 'cell') return null
      const { row, column } = found
      if (row !== undefined && column !== undefined) return [...root.querySelectorAll(`[${CELL_ATTR}="${row},${column}"]`)]
      if (row !== undefined) return [...root.querySelectorAll(`[${ROW_HEAD_ATTR}="${row}"], [${CELL_ATTR}^="${row},"]`)]
      // A whole column: its header and the last row drawn, which the outline spans.
      const cells = [...root.querySelectorAll(`[${CELL_ATTR}$=",${column}"]`)]
      const head = root.querySelector(`[${COLUMN_HEAD_ATTR}="${column}"]`)
      return [...(head ? [head] : []), ...cells.slice(-1)]
    },
    pick(from): CommentPart | null {
      const cell = from.closest(`[${CELL_ATTR}]`)
      if (cell) {
        const [r, c] = (cell.getAttribute(CELL_ATTR) ?? '').split(',').map(v => num(v))
        const column = c === null || c === undefined ? null : named(c)
        if (r === null || r === undefined || r < 1 || !column) return null
        const q = quotePart({ kind: 'cell', row: r, column }, content)
        return q.ok ? q.part : null
      }
      const rowHead = from.closest(`[${ROW_HEAD_ATTR}]`)
      if (rowHead) {
        const r = num(rowHead.getAttribute(ROW_HEAD_ATTR))
        if (r === null || r < 1) return null
        const q = quotePart({ kind: 'cell', row: r }, content)
        return q.ok ? q.part : null
      }
      const columnHead = from.closest(`[${COLUMN_HEAD_ATTR}]`)
      const c = columnHead ? num(columnHead.getAttribute(COLUMN_HEAD_ATTR)) : null
      const column = c === null ? null : named(c)
      if (!column) return null
      const q = quotePart({ kind: 'cell', column }, content)
      return q.ok ? q.part : null
    },
  }
}
