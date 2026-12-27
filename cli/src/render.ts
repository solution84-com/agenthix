/** A tool's answer as the client prints it: a table or text by default, JSON with `--json`, chosen fields with `--json a,b`. */
import { printable, printableJson, readable } from './output.js'
import { itemsOf, leftOutOf, pickFields, readWhole, recordOf, table } from './table.js'

/** `json` asks for JSON; `fields`, only those fields of each item. */
export type OutputMode = { json: boolean; fields?: string[] }

function parsed(text: string): { value: unknown } | null {
  try {
    return { value: JSON.parse(text) }
  } catch {
    return null
  }
}

export function render(text: string, mode: OutputMode): string {
  const answer = parsed(text)
  if (!answer) return mode.json ? printableJson(text) : printable(text)
  if (mode.fields) return printableJson(pickFields(answer.value, mode.fields))
  if (mode.json) return printableJson(answer.value)
  const list = itemsOf(answer.value)
  if (!list || readWhole(list.items)) return readable(answer.value)
  // A cursor is for scripts (--json); a person is told on standard error when more remain.
  const rest = Object.entries(list.rest).filter(([k, v]) => k !== 'nextCursor' && v !== null && v !== undefined && v !== '')
  return rest.length ? `${table(list.items)}\n\n${readable(Object.fromEntries(rest))}` : table(list.items)
}

/** What a table did not show, so that nobody takes it for all there is; null when it showed everything. */
export function leftOutNote(text: string, mode: OutputMode): string | null {
  const list = mode.json || mode.fields ? null : itemsOf(parsed(text)?.value)
  const fields = list && !readWhole(list.items) ? leftOutOf(list.items) : []
  return fields.length ? `Also in this list: ${fields.map(printable).join(', ')}. See them with --json.` : null
}

/** What one call made or changed, in a few words: its key or id and its title or name, else the start of its answer. */
export function summaryOf(text: string): string {
  const answer = parsed(text)
  const value = answer?.value
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const v = recordOf(value as Record<string, unknown>)
    const name = [v.key ?? v.id ?? v.taskId, v.title ?? v.name].filter(x => typeof x === 'string' || typeof x === 'number')
    if (name.length) return printable(name.join(' ')).replace(/\s*\n\s*/g, ' ')
  }
  const flat = printable(answer ? JSON.stringify(value) : text).replace(/\s*\n\s*/g, ' ').trim()
  return flat.length > 100 ? `${flat.slice(0, 99)}…` : flat || '(no answer)'
}
