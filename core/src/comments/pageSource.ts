/**
 * A page's source built into elements as text, for reading an element an agent moved a comment to (the unit's
 * comments spec, *the agent's side*, section 3, check 4). The page is untrusted: it is only read, never run, and
 * nothing is fetched. One pass over the source, with no backtracking pattern on its text, bounded by
 * `PAGE_ELEMENT_MAX_BYTES`, `PAGE_ELEMENTS_MAX` and `PAGE_DEPTH_MAX`.
 *
 * The elements are built as a browser builds them in the cases a page commonly relies on, so a selector made on the
 * browser's document (the pick script's) finds the same element here: the implied `html`, `head` and `body`; a
 * paragraph closed by a block that opens in it; list items, table cells, rows and options closed by the next; a table's
 * implied `tbody`; void elements; `/>` closing an element inside `svg` or `math`; script, style and the other raw
 * text elements read as text; a template's content left out, as it is of the document. What it does not model (a
 * misnested inline element, content moved out of a table) can make it read another element than the browser draws;
 * the page's own pin script then finds the part by its selector.
 */

export const PAGE_ELEMENT_MAX_BYTES = 2 * 1024 * 1024
export const PAGE_ELEMENTS_MAX = 100_000
export const PAGE_DEPTH_MAX = 512

export type PageElement = {
  tag: string
  attrs: Map<string, string>
  parent: PageElement | null
  kids: (PageElement | string)[]
  /** The line of its start tag in the source, from 1; 0 for an element the source left implied. */
  line: number
  /** Its content is not in the document (a template's), so no selector finds what is in it. */
  inert: boolean
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'param', 'keygen'])
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript'])
const HEAD_ONLY = new Set(['base', 'link', 'meta', 'title', 'style', 'script', 'noscript', 'template'])
const CLOSES_P = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'dialog', 'div', 'dl', 'fieldset', 'figcaption',
  'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'main', 'menu', 'nav', 'ol', 'p',
  'pre', 'section', 'table', 'ul', 'li', 'dd', 'dt'])
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', bull: '•', euro: '€', pound: '£', times: '×' }

export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});?/g, (whole, ref: string) => {
    if (ref[0] === '#') {
      const code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10)
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '�'
    }
    return ENTITIES[ref] ?? whole
  })
}

/** Lower case for ASCII only, so every index into it is an index into the source. */
const asciiLower = (s: string) => s.replace(/[A-Z]/g, c => c.toLowerCase())

const element = (tag: string, parent: PageElement | null, line: number): PageElement =>
  ({ tag, attrs: new Map(), parent, kids: [], line, inert: !!parent && (parent.inert || parent.tag === 'template') })

export type PageTree = { ok: true; html: PageElement; body: PageElement; elements: PageElement[] } | { ok: false }

/** The source's elements in document order, under one `html` with its `head` and `body`; not ok past the bounds. */
export function buildPageTree(source: string): PageTree {
  if (source.length > PAGE_ELEMENT_MAX_BYTES) return { ok: false }
  const lower = asciiLower(source)
  const html = element('html', null, 0)
  const elements: PageElement[] = [html]
  let head: PageElement | null = null
  let body: PageElement | null = null
  const stack: PageElement[] = [html]
  let line = 1
  let counted = 0
  const lineAt = (i: number) => {
    for (let k = counted; k < i; k++) if (source.charCodeAt(k) === 10) line++
    counted = Math.max(counted, i)
    return line
  }
  const top = () => stack[stack.length - 1]
  let failed = false
  const open = (tag: string, at: number, into?: PageElement): PageElement => {
    const parent = into ?? top()
    const el = element(tag, parent, at < 0 ? 0 : lineAt(at))
    parent.kids.push(el)
    elements.push(el)
    if (elements.length > PAGE_ELEMENTS_MAX) failed = true
    return el
  }
  const push = (el: PageElement) => { stack.push(el); if (stack.length > PAGE_DEPTH_MAX) failed = true }
  const ensureHead = () => { if (!head) head = open('head', -1, html) }
  const ensureBody = (at: number) => {
    if (body) return
    ensureHead()
    while (stack.length > 1) stack.pop()
    body = open('body', at, html)
    push(body)
  }
  const inStack = (tag: string, stopAt?: Set<string>) => {
    for (let k = stack.length - 1; k > 0; k--) {
      if (stack[k].tag === tag) return k
      if (stopAt?.has(stack[k].tag)) return -1
    }
    return -1
  }
  const popTo = (k: number) => { stack.length = k }
  const foreign = () => stack.some(e => e.tag === 'svg' || e.tag === 'math')
  const text = (t: string, at: number) => {
    if (!t) return
    if (!body && /^[\s]*$/.test(t)) return
    if (!body && !inHead()) ensureBody(at)
    top().kids.push(decodeEntities(t))
  }
  const inHead = () => stack.length > 1 && stack[1] === head && !!head
  const LIST_SCOPE = new Set(['ul', 'ol', 'table', 'html'])
  const TABLE_SCOPE = new Set(['table', 'html'])

  const startTag = (tag: string, attrs: Map<string, string>, selfClosing: boolean, at: number): number | null => {
    if (tag === 'html') { for (const [k, v] of attrs) if (!html.attrs.has(k)) html.attrs.set(k, v); return null }
    if (tag === 'head') { if (!head && !body) { head = open('head', at, html); head.attrs = attrs; push(head) } return null }
    if (tag === 'body') {
      if (!body) { if (inHead()) popTo(1); ensureBody(at); body!.attrs = attrs; body!.line = lineAt(at) }
      else for (const [k, v] of attrs) if (!body.attrs.has(k)) body.attrs.set(k, v)
      return null
    }
    if (!body) {
      if (HEAD_ONLY.has(tag)) {
        if (!inHead()) { ensureHead(); if (stack.length === 1) push(head!) }
      } else {
        if (inHead()) popTo(1)
        ensureBody(at)
      }
    }
    if (!foreign()) {
      if (CLOSES_P.has(tag)) { const p = inStack('p', new Set(['button', 'table', 'html'])); if (p > 0) popTo(p) }
      if (HEADINGS.has(tag) && HEADINGS.has(top().tag)) stack.pop()
      if (tag === 'li') { const k = inStack('li', LIST_SCOPE); if (k > 0) popTo(k) }
      if (tag === 'dd' || tag === 'dt') { const k = Math.max(inStack('dd', new Set(['dl', 'html'])), inStack('dt', new Set(['dl', 'html']))); if (k > 0) popTo(k) }
      if (tag === 'option' && top().tag === 'option') stack.pop()
      if (tag === 'td' || tag === 'th') { const k = Math.max(inStack('td', TABLE_SCOPE), inStack('th', TABLE_SCOPE)); if (k > 0) popTo(k) }
      if (tag === 'tr') { const k = inStack('tr', TABLE_SCOPE); if (k > 0) popTo(k) }
      if (tag === 'tbody' || tag === 'thead' || tag === 'tfoot') { const k = Math.max(inStack('tbody', TABLE_SCOPE), inStack('thead', TABLE_SCOPE), inStack('tfoot', TABLE_SCOPE)); if (k > 0) popTo(k) }
      if ((tag === 'tr' || tag === 'td' || tag === 'th') && top().tag === 'table') push(open('tbody', -1))
      if ((tag === 'td' || tag === 'th') && ['tbody', 'thead', 'tfoot'].includes(top().tag)) push(open('tr', -1))
    }
    const el = open(tag, at)
    el.attrs = attrs
    if (VOID.has(tag) || (selfClosing && foreign())) return null
    push(el)
    return RAW.has(tag) ? stack.length - 1 : null
  }

  const endTag = (tag: string, at: number) => {
    if (tag === 'html' || tag === 'body') return
    if (tag === 'head') { if (inHead()) popTo(1); return }
    if (tag === 'br') { ensureBody(at); open('br', at); return }
    const k = inStack(tag)
    if (k > 0) { popTo(k); return }
    if (tag === 'p') { ensureBody(at); open('p', at) }
  }

  let i = 0
  const n = source.length
  while (i < n && !failed) {
    const lt = source.indexOf('<', i)
    if (lt < 0) { text(source.slice(i), i); break }
    if (lt > i) text(source.slice(i, lt), i)
    i = lt
    if (lower.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4)
      i = end < 0 ? n : end + 3
      continue
    }
    if (source[i + 1] === '!' || source[i + 1] === '?') {
      const end = source.indexOf('>', i)
      i = end < 0 ? n : end + 1
      continue
    }
    const closing = source[i + 1] === '/'
    const nameAt = i + (closing ? 2 : 1)
    const m = /^[a-z][^\s/>]*/.exec(lower.slice(nameAt, nameAt + 64))
    if (!m) { text('<', i); i += 1; continue }
    const tag = m[0]
    const parsed = readAttrs(source, nameAt + tag.length)
    if (closing) { endTag(tag, i); i = parsed.end; continue }
    const rawAt = startTag(tag, parsed.attrs, parsed.selfClosing, i)
    i = parsed.end
    if (rawAt !== null) {
      const close = lower.indexOf(`</${tag}`, i)
      const end = close < 0 ? n : close
      const raw = stack[rawAt]
      if (tag === 'title' || tag === 'textarea') raw.kids.push(decodeEntities(source.slice(i, end)))
      else raw.kids.push(source.slice(i, end))
      popTo(rawAt)
      const gt = close < 0 ? -1 : source.indexOf('>', close)
      i = gt < 0 ? n : gt + 1
    }
  }
  if (failed) return { ok: false }
  ensureBody(n)
  return { ok: true, html, body: body!, elements }
}

/** A tag's attributes from just after its name, to just after its `>`; each name in lower case, the first kept. */
function readAttrs(source: string, from: number): { attrs: Map<string, string>; selfClosing: boolean; end: number } {
  const attrs = new Map<string, string>()
  let i = from
  const n = source.length
  let selfClosing = false
  const space = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f'
  while (i < n) {
    while (i < n && (space(source[i]) || source[i] === '/')) { selfClosing = source[i] === '/'; i++ }
    if (i >= n) break
    if (source[i] === '>') return { attrs, selfClosing, end: i + 1 }
    selfClosing = false
    const start = i
    while (i < n && !space(source[i]) && source[i] !== '/' && source[i] !== '>' && (source[i] !== '=' || i === start)) i++
    const name = asciiLower(source.slice(start, i))
    while (i < n && space(source[i])) i++
    let value = ''
    if (source[i] === '=') {
      i++
      while (i < n && space(source[i])) i++
      const q = source[i]
      if (q === '"' || q === "'") {
        const close = source.indexOf(q, i + 1)
        const end = close < 0 ? n : close
        value = source.slice(i + 1, end)
        i = end + 1
      } else {
        const s = i
        while (i < n && !space(source[i]) && source[i] !== '>') i++
        value = source.slice(s, i)
      }
    }
    if (name && !attrs.has(name)) attrs.set(name, decodeEntities(value))
  }
  return { attrs, selfClosing, end: n }
}

const BLOCKS = new Set([...CLOSES_P, 'br', 'tr', 'td', 'th', 'tbody', 'thead', 'tfoot', 'caption', 'option', 'body', 'html', 'head'])
const NO_TEXT = new Set(['script', 'style', 'template', 'noscript', 'head', 'iframe', 'noembed', 'noframes'])

/** An element's text as people read it, roughly as `innerText`: no script or style, a break between blocks, spaces collapsed. */
export function pageElementText(el: PageElement, max = 1000): string {
  const out: string[] = []
  let length = 0
  const walk: (PageElement | string)[] = [el]
  while (walk.length && length < max * 4) {
    const next = walk.pop()!
    if (typeof next === 'string') { out.push(next); length += next.length; continue }
    if (next !== el && NO_TEXT.has(next.tag)) continue
    const block = BLOCKS.has(next.tag)
    if (block) { out.push(' '); walk.push(' ') }
    for (let k = next.kids.length - 1; k >= 0; k--) walk.push(next.kids[k])
  }
  return out.join('').replace(/\s+/g, ' ').trim().slice(0, max)
}
