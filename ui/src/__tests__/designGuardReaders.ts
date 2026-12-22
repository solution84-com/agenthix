// What the design guard reads of a source file when a line is not enough: a call or an element read whole, a name
// looked up where it is in scope. Each returns the indexes in the source where the match starts.

/** The index just past the bracket that closes the one at `from`, skipping strings. */
export function closing(source: string, from: number): number {
  let depth = 0
  for (let i = from; i < source.length; i++) {
    const c = source[i]
    if (c === "'" || c === '"' || c === '`') { i = source.indexOf(c, i + 1); if (i < 0) return source.length; continue }
    if (c === '(' || c === '{' || c === '[') depth++
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return i + 1 }
  }
  return source.length
}

/** The opening tag that starts at `from`, braces skipped, up to its `>`. */
export function openingTag(source: string, from: number): string {
  for (let i = from; i < source.length; i++) {
    if (source[i] === '{') { i = closing(source, i) - 1; continue }
    if (source[i] === '>') return source.slice(from, i + 1)
  }
  return source.slice(from)
}

type Range = [number, number]

/** Every `{ … }` of the file, matched, skipping comments and strings that close on their line (JSX text has apostrophes). */
function blocks(source: string): Range[] {
  const found: Range[] = []
  const open: number[] = []
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (c === '/' && source[i + 1] === '/') { i = source.indexOf('\n', i); if (i < 0) break; continue }
    if (c === '/' && source[i + 1] === '*') { i = source.indexOf('*/', i + 2); if (i < 0) break; i++; continue }
    if (c === '`') { i = source.indexOf('`', i + 1); if (i < 0) break; continue }
    if (c === "'" || c === '"') {
      const end = source.indexOf(c, i + 1)
      const eol = source.indexOf('\n', i)
      if (end >= 0 && (eol < 0 || end < eol)) i = end
      continue
    }
    if (c === '{') open.push(i)
    else if (c === '}') { const start = open.pop(); if (start !== undefined) found.push([start, i + 1]) }
  }
  return found
}

const innermost = (found: Range[], at: number): Range | null =>
  found.filter(([a, b]) => a < at && at < b).sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]))[0] ?? null

const CONTROL = /\b(?:if|while|for|switch|catch)\s*$/

/**
 * The places where `name` is the file's own: a function or a variable declared (destructured too) in a block, or a
 * parameter of a function (its body, or the rest of the line for an arrow with an expression). A call outside all of
 * these reaches whatever `name` is globally.
 */
function scopesOf(source: string, name: string): Range[] {
  const within = blocks(source)
  const whole: Range = [0, source.length]
  const scopes: Range[] = []
  const declared = new RegExp(`\\bfunction\\s+${name}\\b|\\b(?:const|let|var)\\s+${name}\\b|\\b(?:const|let|var)\\s*[\\[{][^=;]*\\b${name}\\b[^=;]*[\\]}]\\s*=`, 'g')
  for (const m of source.matchAll(declared)) scopes.push(innermost(within, m.index) ?? whole)
  const param = new RegExp(`[(,]\\s*(?:\\{[^{}]*\\b${name}\\b[^{}]*\\}|${name})\\s*(?::[^,)=]+)?(?:=[^,)]+)?[,)]`, 'g')
  for (const m of source.matchAll(param)) {
    const open = source.lastIndexOf('(', m.index + (m[0][0] === '(' ? 1 : 0))
    if (CONTROL.test(source.slice(Math.max(0, open - 12), open))) continue
    const end = closing(source, open)
    const after = source.slice(end).match(/^\s*(?::[^{=]+?)?\s*(=>)?\s*(\{)?/)
    if (!after || (!after[1] && !after[2])) continue
    const body = end + after[0].length - 1
    scopes.push(after[2] ? (within.find(([a]) => a === body) ?? whole) : [end, source.indexOf('\n', end) < 0 ? source.length : source.indexOf('\n', end)])
  }
  return scopes
}

/**
 * The browser's own dialogs: `window.alert(` and a bare `alert(`, `confirm(` or `prompt(` that no declaration of that
 * name in scope at the call answers. A function of the file's own named `confirm` (a dialog's action) is not one, but
 * only where it is declared: another function's bare `confirm('…')` in the same file is still the browser's.
 */
export function browserDialogs(source: string): number[] {
  const at: number[] = []
  for (const m of source.matchAll(/(?<![\w.$])(window\.)?(alert|confirm|prompt)\(/g)) {
    if (m[1] || !scopesOf(source, m[2]).some(([a, b]) => a <= m.index && m.index < b)) at.push(m.index)
  }
  return at
}

const QUERY_CALL = String.raw`use\w*Quer\w*\s*\(`

/**
 * What this file's queries' failures are called, each with where that name is the query's: `q.error` of a query held
 * whole, and `error` as it is destructured from one. A function of the same file that keeps its own `error` (a press
 * that failed) is another name.
 */
function queryFailures(source: string): { pattern: RegExp; name: string; scope: Range }[] {
  const within = blocks(source)
  const whole: Range = [0, source.length]
  const found: { pattern: RegExp; name: string; scope: Range }[] = []
  const add = (name: string, pattern: string, at: number) => found.push({ name, pattern: new RegExp(pattern), scope: innermost(within, at) ?? whole })
  for (const m of source.matchAll(new RegExp(String.raw`\bconst\s+(\w+)\s*=\s*${QUERY_CALL}`, 'g'))) add(m[1], String.raw`\b${m[1]}\.(?:error|failureReason)\b`, m.index)
  for (const m of source.matchAll(new RegExp(String.raw`\bconst\s*\{([^}]*)\}\s*=\s*${QUERY_CALL}`, 'g'))) {
    for (const f of m[1].matchAll(/\b(?:error|failureReason)\b(?:\s*:\s*(\w+))?/g)) add(f[1] ?? f[0], String.raw`\b${f[1] ?? f[0]}\b`, m.index)
  }
  return found
}

const sameRange = (a: Range, b: Range) => a[0] === b[0] && a[1] === b[1]

/** Whether `text`, written at `at`, names a failure of a query that is in scope there. */
function namesQueryFailure(source: string, failures: ReturnType<typeof queryFailures>, text: string, at: number): boolean {
  return failures.some(({ pattern, name, scope }) => {
    if (!pattern.test(text) || at < scope[0] || at >= scope[1]) return false
    const nearest = scopesOf(source, name).filter(([a, b]) => a <= at && at < b).sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]))[0]
    return !nearest || sameRange(nearest, scope)
  })
}

/** The words a dialog is given, as the call or the element writes them (its first argument, or `text={…}`), and whether it is the dialog. */
function dialogText(source: string, at: number, tag: boolean): { text: string; asDialog: boolean } {
  if (tag) {
    const opening = openingTag(source, at)
    const brace = opening.search(/\btext=\{/)
    const text = brace < 0 ? '' : opening.slice(opening.indexOf('{', brace) + 1, closing(opening, opening.indexOf('{', brace)) - 1)
    return { text, asDialog: /\bkind=["']alert["']/.test(opening) }
  }
  const open = source.indexOf('(', at)
  const args = source.slice(open + 1, closing(source, open) - 1)
  return { text: args.split(/,\s*\{/)[0], asDialog: /\bkind:\s*['"]alert['"]/.test(args) }
}

/**
 * A dialog handed a query's failure: a read the screen made on its own that failed is never a dialog (handlers 7 and
 * 8, `useBackgroundRead`); only a press that failed is.
 */
export function dialogsOfFailedReads(source: string): number[] {
  const failures = queryFailures(source)
  if (!failures.length) return []
  const at: number[] = []
  for (const m of source.matchAll(/(?<!function )\buseAttentionWhen\(/g)) {
    const { text, asDialog } = dialogText(source, m.index, false)
    if (asDialog && namesQueryFailure(source, failures, text, m.index)) at.push(m.index)
  }
  for (const m of source.matchAll(/<ShowAttention\b/g)) {
    const { text, asDialog } = dialogText(source, m.index, true)
    if (asDialog && namesQueryFailure(source, failures, text, m.index)) at.push(m.index)
  }
  return at
}

const LAYER_ROLE = /\brole=["'](?:menu|dialog|alertdialog|listbox|tooltip)["']|\baria-modal\b/
// The fills the dark theme re-steps inside a raised layer: a layer drawn in one of these is the same colour as the
// page's hover, pressed or chosen state, which then cannot be seen on it. The page's own levels (surface-0, surface-1,
// card) and `bg-popover` are not.
const STEPPED_FILL = /(?<![\w:-])bg-(?:surface-[23]|surface-hover|surface-pressed|selected|chip|field|segment(?:-chosen)?|button-secondary|card-quiet|card-hover)(?![\w-])/

/**
 * A raised layer — a menu, listbox, dialog or tooltip, named so by its role — drawn in a fill of the page's own
 * states instead of `bg-popover`. The dark theme re-steps the hover, pressed, chosen and field fills only under
 * `bg-popover` (`ui/src/theme/tokens.css`), so inside such a layer they would sink into it.
 */
export function raisedLayersWithoutColours(source: string): number[] {
  const at: number[] = []
  for (const m of source.matchAll(/<[A-Za-z][\w.]*/g)) {
    const tag = openingTag(source, m.index)
    if (LAYER_ROLE.test(tag) && STEPPED_FILL.test(tag) && !/\bbg-popover\b/.test(tag)) at.push(m.index)
  }
  return at
}
