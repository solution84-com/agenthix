/**
 * Lists as people read them, and the fields a script asks for. A list is an answer that is a list of records, or an
 * envelope holding one (`{ tasks: [...], total, note }`): the table shows a few columns of each record, and `--json
 * key,title` picks those fields of each.
 */
import { UsageError } from './commands.js'
import { printable } from './output.js'

type Row = Record<string, unknown>

const MAX_COLUMNS = 6
const MAX_CELL = 48
/** The columns people look for first, in this order; the rest follow as hq sent them. */
const PREFERRED = ['key', 'id', 'title', 'name', 'column', 'state', 'status', 'type', 'priority', 'labels', 'milestone', 'parent', 'agent']
/** Ids of other things are for scripts (`--json`), not for reading. */
const OTHER_ID = /.Ids?$/

/** What a person wrote is read whole: a list whose records hold it is no table. */
const THEIR_WORDS = 'words'

const isRow = (v: unknown): v is Row => v !== null && typeof v === 'object' && !Array.isArray(v)
const isScalar = (v: unknown) => v === null || v === undefined || typeof v !== 'object'

/**
 * The one list an envelope holds, beside nothing but plain values (a total, a note, a cursor); null when `value` is no
 * envelope. A record that names itself (a key, an id, a title or a name) is a record holding a list, not an envelope.
 */
function envelopeOf(value: unknown): { key: string; items: unknown[]; rest: Row } | null {
  if (!isRow(value)) return null
  const lists = Object.entries(value).filter(([, v]) => Array.isArray(v))
  if (lists.length !== 1) return null
  const [key, items] = lists[0] as [string, unknown[]]
  const rest = Object.fromEntries(Object.entries(value).filter(([k]) => k !== key))
  const named = ['key', 'id', 'title', 'name'].some(k => k in rest)
  return !named && Object.values(rest).every(isScalar) ? { key, items, rest } : null
}

/** The records of a list answer, with what the envelope says beside them; null when the answer is not a list of records. */
export function itemsOf(value: unknown): { items: Row[]; key: string | null; rest: Row } | null {
  if (Array.isArray(value)) return value.length > 0 && value.every(isRow) ? { items: value, key: null, rest: {} } : null
  const envelope = envelopeOf(value)
  if (!envelope || envelope.items.length === 0 || !envelope.items.every(isRow)) return null
  return { items: envelope.items as Row[], key: envelope.key, rest: envelope.rest }
}

/** A value as one cell: a record by its name, a list as its parts, never more than one line. */
function cellOf(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return v.map(cellOf).filter(Boolean).join(', ')
  if (isRow(v)) {
    const name = v.key ?? v.name ?? v.title ?? v.label ?? v.id
    return isScalar(name) && name !== null && name !== undefined ? cellOf(name) : ''
  }
  return printable(String(v)).replace(/\s*\n\s*/g, ' ').replace(/\t/g, ' ')
}

export const readWhole = (items: readonly Row[]): boolean => items.some(item => THEIR_WORDS in item)

/** The fields a table leaves out though a record has them, ids of other things aside: they are only in `--json`. */
export function leftOutOf(items: readonly Row[]): string[] {
  const columns = columnsOf(items)
  const keys = [...new Set(items.flatMap(item => Object.keys(item)))]
  return keys.filter(k => !columns.includes(k) && !OTHER_ID.test(k) && k !== 'id' && items.some(item => cellOf(item[k]) !== ''))
}

export function columnsOf(items: readonly Row[]): string[] {
  const keys: string[] = []
  for (const item of items) for (const k of Object.keys(item)) if (!keys.includes(k)) keys.push(k)
  const shown = keys.filter(k => items.some(item => cellOf(item[k]) !== ''))
  const ordered = [...PREFERRED.filter(k => shown.includes(k)), ...shown.filter(k => !PREFERRED.includes(k) && !OTHER_ID.test(k))]
  // A row with a key is named by it; its id is for --json.
  const columns = ordered.filter(k => !(k === 'id' && ordered.includes('key'))).slice(0, MAX_COLUMNS)
  return columns.length ? columns : shown.slice(0, MAX_COLUMNS)
}

const cut = (text: string) => (text.length > MAX_CELL ? `${text.slice(0, MAX_CELL - 1)}…` : text)

/** The records as a table: a header, then a line each, columns two spaces apart. */
export function table(items: readonly Row[]): string {
  const columns = columnsOf(items)
  const rows = [columns.map(c => printable(c).toUpperCase()), ...items.map(item => columns.map(c => cut(cellOf(item[c]))))]
  const widths = columns.map((_, i) => Math.max(...rows.map(r => r[i]!.length)))
  return rows.map(r => r.map((cell, i) => cell.padEnd(widths[i]!)).join('  ').trimEnd()).join('\n')
}

/** `key,title,labels` → its field names. */
export function fieldsOf(text: string): string[] {
  const fields = text.split(',').map(f => f.trim())
  if (fields.some(f => !f)) throw new UsageError(`--json takes field names separated by commas, like --json key,title`)
  return fields
}

/**
 * One thing made or changed: hq tells a task as `{ taskId, task: { key, title, … } }`, and what is inside is what people
 * mean. Only that: a task's own details name its parent and its milestone beside it, which are other things.
 */
export function recordOf(value: Row): Row {
  return isRow(value.task) && 'taskId' in value && !('title' in value) ? { ...value.task, ...value } : value
}

/** Only `fields` of each item of a list answer, or of a single record. A field no item has is refused, by name. */
export function pickFields(value: unknown, fields: readonly string[]): unknown {
  const list = Array.isArray(value) ? value : envelopeOf(value)?.items
  const records = list ?? (isRow(value) ? [recordOf(value)] : null)
  if (!records || !records.every(isRow)) throw new UsageError('This answer has no fields to choose from: use --json alone.')
  const known = new Set(records.flatMap(r => Object.keys(r)))
  const missing = records.length ? fields.filter(f => !known.has(f)) : []
  if (missing.length) throw new UsageError(`No field ${missing.join(', ')} in this answer. Its fields: ${[...known].join(', ')}`)
  const pick = (r: Row) => Object.fromEntries(fields.map(f => [f, r[f] ?? null]))
  return list ? records.map(pick) : pick(records[0]!)
}
