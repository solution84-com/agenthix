/**
 * What the client prints. Help and results come from the hq it talks to, so nothing hq sends may drive the
 * terminal: escape sequences go whole, then every other control character but a line break and a
 * tab, and the characters that reorder text on screen.
 */

const REDACTED = '[redacted]'

// CSI (ESC [ … final), OSC (ESC ] … BEL or ESC \), DCS, SOS, PM and APC strings (ESC P|X|^|_ … ESC \), then any other
// two-character escape.
// The same as their one-character C1 forms (U+009B is CSI, U+009D OSC, U+0090 DCS), ended by ST (U+009C) too.
const ESCAPES =
  /(?:\x1b\[|\u009b)[0-?]*[ -/]*[@-~]|(?:\x1b\]|\u009d)[\s\S]*?(?:\x07|\x1b\\|\u009c|$)|(?:\x1b[PX^_]|[\u0090\u0098\u009e\u009f])[\s\S]*?(?:\x1b\\|\u009c|$)|\x1b[\s\S]?/g
// C0 but line feed and tab, DEL, C1 (which some terminals read as escapes: U+009B is CSI), and the bidirectional
// controls that make text read other than it is.
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f-\x9f؜‎‏‪-‮⁦-⁩]/g

export function printable(text: string): string {
  return text.replace(ESCAPES, '').replace(CONTROLS, '')
}

/**
 * The client's own token out of what it prints, even where hq echoed it back. Only that one: the client is
 * not a scanner, and other text is printed as hq sent it.
 */
export function withoutOwnToken(text: string, token: string | null): string {
  return token ? text.split(token).join(REDACTED) : text
}

/**
 * JSON for scripts: what JSON leaves unescaped of the characters above is escaped, so the output is still valid JSON.
 * `oneLine` for a stream of one object a line.
 */
export function printableJson(value: unknown, oneLine = false): string {
  return JSON.stringify(value, null, oneLine ? undefined : 2)
    .replace(CONTROLS, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

/** A result as readable text: objects as `key: value` lines, lists one item after another, nesting indented. */
export function readable(value: unknown, indent = ''): string {
  if (value === null || value === undefined) return `${indent}(none)`
  if (typeof value !== 'object') return `${indent}${printable(String(value))}`
  if (Array.isArray(value)) {
    if (value.length === 0) return `${indent}(none)`
    const items = value.map(item => (isScalar(item) ? `${indent}- ${scalar(item)}` : readable(item, indent)))
    // Records are set apart by a blank line at the top level; plain values are one list.
    return items.join(value.every(isScalar) || indent ? '\n' : '\n\n')
  }
  const lines: string[] = []
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    const name = printable(key)
    if (isScalar(v)) lines.push(`${indent}${name}: ${scalar(v)}`)
    else if (Array.isArray(v) && v.length === 0) lines.push(`${indent}${name}: (none)`)
    else lines.push(`${indent}${name}:`, readable(v, `${indent}  `))
  }
  return lines.length ? lines.join('\n') : `${indent}(none)`
}

function isScalar(v: unknown): boolean {
  return v === null || v === undefined || typeof v !== 'object'
}

function scalar(v: unknown): string {
  if (v === null || v === undefined) return '(none)'
  const text = printable(String(v))
  // A value of several lines starts on its own line, so each line keeps its meaning.
  return text.includes('\n') ? `\n    ${text.split('\n').join('\n    ')}` : text
}
