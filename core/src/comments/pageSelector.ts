/**
 * The selectors an agent may move a page's comment to, and finding the one element one names in a page's source
 * (pageSource.ts). Only a subset that reads the same here as in a browser's `querySelector` is taken: a tag or `*`,
 * `#id`, `.class`, `[attr]`, `[attr="value"]`, `:nth-of-type(n)`, `:nth-child(n)`, `:first-child`, `:last-child`,
 * `:first-of-type`, `:last-of-type`, joined by a space or `>`. Anything else is refused rather than read another
 * way. A search is bounded by `SELECTOR_STEPS_MAX` steps, so a selector cannot make it run long.
 */
import { buildPageTree, pageElementText, type PageElement } from './pageSource.js'

type Simple =
  | { kind: 'tag'; tag: string }
  | { kind: 'id'; id: string }
  | { kind: 'class'; name: string }
  | { kind: 'attr'; name: string; value?: string }
  | { kind: 'nth'; ofType: boolean; n: number; last?: boolean }

export type PageSelector = { compounds: Simple[][]; combinators: ('child' | 'descendant')[] }

export const SELECTOR_STEPS_MAX = 2_000_000
const IDENT = /^-?[_a-zA-Z\u00a0-\uffff][-_a-zA-Z0-9\u00a0-\uffff]*/
const NTH = /^:(nth-of-type|nth-child)\(\s*([1-9][0-9]{0,6})\s*\)/
const PLAIN_PSEUDO = /^:(first-child|last-child|first-of-type|last-of-type)(?![-\w(])/

/** The selector as a list of compounds, or null when it is outside the subset. */
export function readPageSelector(selector: string): PageSelector | null {
  const s = selector.trim()
  if (!s || s.length > 1000) return null
  const compounds: Simple[][] = []
  const combinators: ('child' | 'descendant')[] = []
  let i = 0
  while (i < s.length) {
    const compound: Simple[] = []
    const tag = /^(\*|[a-zA-Z][a-zA-Z0-9-]*)/.exec(s.slice(i))
    if (tag) { if (tag[0] !== '*') compound.push({ kind: 'tag', tag: tag[0].toLowerCase() }); i += tag[0].length }
    for (;;) {
      const rest = s.slice(i)
      let m: RegExpExecArray | null
      if (rest[0] === '#' && (m = IDENT.exec(rest.slice(1)))) { compound.push({ kind: 'id', id: m[0] }); i += 1 + m[0].length; continue }
      if (rest[0] === '.' && (m = IDENT.exec(rest.slice(1)))) { compound.push({ kind: 'class', name: m[0] }); i += 1 + m[0].length; continue }
      if ((m = /^\[\s*([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"\\]*)"|'([^'\\]*)'|(-?[_a-zA-Z][-_a-zA-Z0-9]*))\s*)?\]/.exec(rest))) {
        const value = m[2] ?? m[3] ?? m[4]
        compound.push({ kind: 'attr', name: m[1].toLowerCase(), ...(value !== undefined && { value }) })
        i += m[0].length
        continue
      }
      if ((m = NTH.exec(rest))) { compound.push({ kind: 'nth', ofType: m[1] === 'nth-of-type', n: Number(m[2]) }); i += m[0].length; continue }
      if ((m = PLAIN_PSEUDO.exec(rest))) {
        compound.push({ kind: 'nth', ofType: m[1].endsWith('of-type'), n: 1, ...(m[1].startsWith('last') && { last: true }) })
        i += m[0].length
        continue
      }
      break
    }
    if (!tag && compound.length === 0) return null
    compounds.push(compound)
    const gap = /^\s*(>)?\s*/.exec(s.slice(i))!
    if (i + gap[0].length >= s.length) { if (gap[1]) return null; i = s.length; break }
    if (gap[0].length === 0) return null
    combinators.push(gap[1] ? 'child' : 'descendant')
    i += gap[0].length
  }
  return compounds.length > 0 ? { compounds, combinators } : null
}

type Positions = { first: number; firstOfType: number; last: number; lastOfType: number }

/** Each element's place among its siblings, counted once per parent, so a search stays linear in the siblings. */
function positionsOf(cache: Map<PageElement, Positions>, el: PageElement): Positions {
  const known = cache.get(el)
  if (known) return known
  const sibs = el.parent ? el.parent.kids.filter((k): k is PageElement => typeof k !== 'string') : [el]
  const total = new Map<string, number>()
  for (const k of sibs) total.set(k.tag, (total.get(k.tag) ?? 0) + 1)
  const seen = new Map<string, number>()
  sibs.forEach((k, i) => {
    const t = (seen.get(k.tag) ?? 0) + 1
    seen.set(k.tag, t)
    cache.set(k, { first: i + 1, firstOfType: t, last: sibs.length - i, lastOfType: total.get(k.tag)! - t + 1 })
  })
  return cache.get(el)!
}

function matchesSimple(el: PageElement, s: Simple, cache: Map<PageElement, Positions>): boolean {
  switch (s.kind) {
    case 'tag': return el.tag === s.tag
    case 'id': return el.attrs.get('id') === s.id
    case 'class': return (el.attrs.get('class') ?? '').split(/[ \t\n\r\f]+/).includes(s.name)
    case 'attr': return el.attrs.has(s.name) && (s.value === undefined || el.attrs.get(s.name) === s.value)
    case 'nth': {
      const p = positionsOf(cache, el)
      return (s.last ? (s.ofType ? p.lastOfType : p.last) : (s.ofType ? p.firstOfType : p.first)) === s.n
    }
  }
}

/** Whether `el` matches the selector; `budget.left` counts down each element tried, and the search stops at 0. */
function matches(el: PageElement, sel: PageSelector, k: number, budget: { left: number; cache: Map<PageElement, Positions> }): boolean {
  if (--budget.left < 0) return false
  if (!sel.compounds[k].every(s => matchesSimple(el, s, budget.cache))) return false
  if (k === 0) return true
  if (sel.combinators[k - 1] === 'child') return !!el.parent && matches(el.parent, sel, k - 1, budget)
  for (let a = el.parent; a; a = a.parent) {
    if (matches(a, sel, k - 1, budget)) return true
    if (budget.left < 0) return false
  }
  return false
}

export type PageElementRead =
  | { ok: true; text: string; line: number }
  | { ok: false; reason: 'selector' | 'none' | 'many' | 'outside' | 'too-large' }

/** The one element in the page's body the selector names, with its text and its line in the source. */
export function readPageElement(selector: string, source: string): PageElementRead {
  const sel = readPageSelector(selector)
  if (!sel) return { ok: false, reason: 'selector' }
  const tree = buildPageTree(source)
  if (!tree.ok) return { ok: false, reason: 'too-large' }
  const budget = { left: SELECTOR_STEPS_MAX, cache: new Map<PageElement, Positions>() }
  const found: PageElement[] = []
  const last = sel.compounds.length - 1
  for (const el of tree.elements) {
    if (el.inert) continue
    if (matches(el, sel, last, budget)) { found.push(el); if (found.length > 1) return { ok: false, reason: 'many' } }
    if (budget.left < 0) return { ok: false, reason: 'too-large' }
  }
  if (found.length === 0) return { ok: false, reason: 'none' }
  let inBody = false
  for (let a: PageElement | null = found[0]; a; a = a.parent) if (a === tree.body) inBody = true
  if (!inBody) return { ok: false, reason: 'outside' }
  return { ok: true, text: pageElementText(found[0]), line: found[0].line }
}
