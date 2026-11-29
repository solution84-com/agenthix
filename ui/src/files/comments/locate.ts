/**
 * Finding a stored part in a file as it is now (the unit's comments spec, *the part and re-finding it*, section 2): the
 * pure half of a renderer's `locate`. The view never writes back what it found: a pin is drawn from the stored part
 * each time the file is opened.
 *
 * - `lines`, `block`: the same text, as a whole run of lines, at the place nearest the old lines when it occurs more
 *   than once.
 * - `path`: the path exists in the tree now.
 * - `cell`: the column's header is found, and the row by its position when the value still matches, else by the value
 *   when it occurs once in the column.
 * - `node`: a node of that name is in the diagram's source.
 * - `area`: never searched; drawn as it was.
 */
import { csvRows, jsonPathSteps, quotePart, type CommentFileState, type CommentPart } from '@agenthix/core'

export type Located =
  | { kind: 'lines'; lines: [number, number] }
  | { kind: 'path'; path: string }
  | { kind: 'cell'; row?: number; column?: number }
  | { kind: 'node'; node: string }
  | { kind: 'area'; area: [number, number, number, number]; page?: number; changedSince: boolean }

function lineList(content: string): string[] {
  const lines = content.split(/\r\n|\n|\r/)
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** Where a run of lines with this text is now, nearest `near` (1-based start); null when it is not there as a whole. */
export function findLines(content: string, text: string, near: number): [number, number] | null {
  const want = lineList(text)
  if (want.length === 0 || (want.length === 1 && want[0].trim() === '')) return null
  const have = lineList(content)
  let best: number | null = null
  for (let i = 0; i + want.length <= have.length; i++) {
    let same = true
    for (let j = 0; j < want.length && same; j++) same = have[i + j] === want[j]
    if (same && (best === null || Math.abs(i + 1 - near) < Math.abs(best + 1 - near))) best = i
  }
  return best === null ? null : [best + 1, best + want.length]
}

/** The part's place in `content`, or null when it cannot be found confidently (it reads *Unpinned*). */
export function locatePart(part: CommentPart, content: string, fileState: CommentFileState): Located | null {
  switch (part.kind) {
    case 'lines':
    case 'block': {
      if (fileState === 'same' && !part.cut) return { kind: 'lines', lines: part.lines }
      if (part.cut) {
        // A cut quote cannot be matched as a whole: the stored lines stand only while they still start the same.
        const now = quotePart({ kind: part.kind, lines: part.lines }, content)
        return now.ok && 'text' in now.part && now.part.text.startsWith(part.text) ? { kind: 'lines', lines: part.lines } : null
      }
      const found = findLines(content, part.text, part.lines[0])
      return found ? { kind: 'lines', lines: found } : null
    }
    case 'path': {
      if (!jsonPathSteps(part.path)) return null
      const now = quotePart({ kind: 'path', path: part.path }, content)
      return now.ok ? { kind: 'path', path: part.path } : null
    }
    case 'cell':
      return locateCell(part, content, fileState)
    case 'node':
      return quotePart({ kind: 'node', node: part.node }, content).ok ? { kind: 'node', node: part.node } : null
    case 'area':
      return { kind: 'area', area: part.area, ...(part.page !== undefined && { page: part.page }), changedSince: fileState === 'changed' }
    case 'element':
    case 'text':
      // Found by their framed renderer, inside its frame; not from the file's text here.
      return null
  }
}

function locateCell(part: Extract<CommentPart, { kind: 'cell' }>, content: string, fileState: CommentFileState): Located | null {
  const rows = csvRows(content.replace(/^\uFEFF/, ''))
  const header = rows[0] ?? []
  const column = part.column === undefined ? undefined : header.indexOf(part.column)
  if (column === -1) return null
  if (part.row === undefined) return { kind: 'cell', column }
  if (column === undefined) {
    // A whole row: it stands while its text is the same.
    const now = rows[part.row]
    return now && (fileState === 'same' || now.join(', ') === part.text) ? { kind: 'cell', row: part.row } : null
  }
  const at = rows[part.row]?.[column]
  if (fileState === 'same' || at === part.text) return { kind: 'cell', row: part.row, column }
  const matches = rows.slice(1).map((r, i) => (r[column] === part.text ? i + 1 : -1)).filter(i => i > 0)
  return matches.length === 1 ? { kind: 'cell', row: matches[0], column } : null
}
