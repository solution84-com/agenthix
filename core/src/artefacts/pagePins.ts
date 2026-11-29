/**
 * A page's pins (the unit's comments spec, *Screens*, and comments-parts section 1, `locate` and `pin`): where each open
 * comment's part sits in a page drawn in its frame, so hq's viewer can draw the numbered pins, the outline and the pin's
 * card over the frame. The pins and the card are hq's own elements; the page only says where.
 *
 * - **hq's viewer** sends the wrapper each part to find (`ARTEFACT_PAGE_PINS_MESSAGE`): an element's selector, text and
 *   where it sat, or an area's four fractions, under a key that is its index in the list. No comment id, number, words,
 *   author or state goes in: what the page is told is its own content, and which of it to scroll to.
 * - **The wrapper** passes the parts down only from its parent on hq's origin, rebuilt field by field, and passes the
 *   places back only while it holds parts, rebuilt field by field: a key and a rectangle, or a key and `lost`.
 * - **The page**: the platform's pin script finds each part (its selector with the same text; failing that the one
 *   element with that text; failing that the element with that text nearest where it sat; failing those, the element
 *   its selector finds, only with evidence it is the same element, reworded: its words close to the old text's
 *   (`PAGE_PIN_TEXT_CLOSE`), or a stable `#id` in the selector's last step) and reports its rectangle
 *   in the frame's coordinates, again after a scroll, a resize or a change to the page. Without that evidence the part
 *   is lost (*Unpinned*): a position selector (`p:nth-of-type(3)`) names the next element once a part is removed.
 *   It runs in the page's own realm, so the page can report anything: it can misplace a pin or call a part lost, and
 *   nothing more.
 */
import { readArea } from '../comments/commentParts.js'

/** hq's viewer to the wrapper (and the wrapper to the page): the parts to find, and the one to scroll to. */
export const ARTEFACT_PAGE_PINS_MESSAGE = 'agenthix:comment-pins'
/** The page to the wrapper (and the wrapper to hq's viewer): where each part is drawn now. */
export const ARTEFACT_PAGE_PLACES_MESSAGE = 'agenthix:comment-places'

/** The most parts one page is asked to find. */
export const PAGE_PINS_MAX = 200

/**
 * How close an element's text must be to a part's old text for the element its selector finds to keep the pin when
 * no search by text finds the part: the Sørensen–Dice coefficient of the two texts' distinct words (letters and
 * digits, lower-cased), at least this. A reworded headline ("Storefront 2.0 launches 1 December 2026" to "Storefront
 * 2.0 is here") scores 0.5; the paragraph after a removed one about 0 to 0.3, short or several hundred letters long.
 * (Letter pairs were tried first: two unrelated paragraphs of 300 letters share most of them, and scored over 0.6.)
 */
export const PAGE_PIN_TEXT_CLOSE = 0.4

export type PagePinPart =
  | { key: number; kind: 'element'; element: string; text: string; near?: [number, number] }
  | { key: number; kind: 'area'; area: [number, number, number, number] }

/** Where a part is drawn, in the frame's own coordinates (left, top, width, height), or that it cannot be found. */
export type PagePlace = { key: number; rect: [number, number, number, number] } | { key: number; lost: true }

export function pagePinsMessage(parts: readonly PagePinPart[], reveal: number | null) {
  return { type: ARTEFACT_PAGE_PINS_MESSAGE, parts: parts.slice(0, PAGE_PINS_MAX), reveal }
}

const key = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < PAGE_PINS_MAX
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const PLACE_LIMIT = 1e7

/** The places a page reports, or null for anything not exactly that message: each a key and a rectangle, or lost. */
export function readPagePlacesMessage(data: unknown): PagePlace[] | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { type?: unknown; places?: unknown }
  if (m.type !== ARTEFACT_PAGE_PLACES_MESSAGE || !Array.isArray(m.places) || m.places.length > PAGE_PINS_MAX) return null
  const out: PagePlace[] = []
  for (const p of m.places as unknown[]) {
    if (typeof p !== 'object' || p === null) return null
    const { key: k, rect, lost } = p as { key?: unknown; rect?: unknown; lost?: unknown }
    if (!key(k)) return null
    if (lost === true) { out.push({ key: k, lost: true }); continue }
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(n => finite(n) && Math.abs(n) <= PLACE_LIMIT)) return null
    const [x, y, w, h] = rect as number[]
    if (w < 0 || h < 0) return null
    out.push({ key: k, rect: [x, y, w, h] })
  }
  return out
}

/** A part as the page is told it: only an element's or an area's fields; null for anything else. */
export function pagePinPart(k: number, part: { kind: string; element?: unknown; text?: unknown; near?: unknown; area?: unknown }): PagePinPart | null {
  if (!key(k)) return null
  if (part.kind === 'element' && typeof part.element === 'string' && part.element.length > 0 && part.element.length <= 1000) {
    const near = Array.isArray(part.near) && part.near.length === 2 && part.near.every(finite) ? [part.near[0], part.near[1]] as [number, number] : undefined
    return { key: k, kind: 'element', element: part.element, text: typeof part.text === 'string' ? part.text.slice(0, 1000) : '', ...(near && { near }) }
  }
  if (part.kind === 'area') {
    const area = readArea(part.area)
    return area ? { key: k, kind: 'area', area } : null
  }
  return null
}

/*
 * The pin script, run in the page as plain script beside the pick script, with the two message types and
 * `PAGE_PIN_TEXT_CLOSE` as its arguments. It finds each part it was given and reports where it is drawn, once a frame
 * at most and only when that moved, after the parts change, the page scrolls or resizes, or the document changes; it
 * scrolls the part named by `reveal` into view once. It draws nothing in the page.
 */
/* eslint-disable */
function pagePinScript(PINS: string, PLACES: string, CLOSE: number) {
  // Core has no DOM types: the page's globals are read from globalThis.
  var g: any = globalThis
  var d: any = g.document
  var parts: any[] = []
  var reveal: any = null
  var revealed: any = null
  var frame = 0
  var sent = ''
  function norm(s: any) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 1000) }
  function textOf(el: any) { return norm(el.innerText || el.textContent) }
  function wordsOf(s: string) { return new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) }
  // The two texts' distinct words in common, as a share of both (Sørensen–Dice): 1 is the same words.
  function close(a: string, b: string) {
    var A = wordsOf(a), B = wordsOf(b)
    if (A.size === 0 || B.size === 0) return false
    var both = 0
    A.forEach(function (w: string) { if (B.has(w)) both++ })
    return (2 * both) / (A.size + B.size) >= CLOSE
  }
  // The selector's last step names the element by an id (`main > #launch-date`): the page's own stable name for it.
  function byId(sel: string) {
    var last = '', depth = 0, quote = ''
    for (var i = 0; i < sel.length; i++) {
      var c = sel[i]
      if (quote) { if (c === quote) quote = ''; last += c; continue }
      if (c === '"' || c === "'") { quote = c; last += c; continue }
      if (c === '[') depth++
      if (c === ']') depth--
      if (depth === 0 && (c === ' ' || c === '>' || c === '+' || c === '~')) { last = ''; continue }
      last += c
    }
    return /#[^\s#.\[:]+/.test(last.replace(/\[[^\]]*\]/g, ''))
  }
  // The element the selector finds keeps the pin only with evidence it is the part, reworded; otherwise it is another
  // element that took the removed part's place, and the part is lost.
  function kept(el: any, p: any) { return el && (byId(p.element) || close(textOf(el), norm(p.text))) ? el : null }
  function find(p: any, texts: any) {
    var el: any = null
    try { el = d.querySelector(p.element) } catch (e) { el = null }
    if (el && textOf(el) === norm(p.text)) return el
    var want = norm(p.text)
    if (!want || !d.body) return kept(el, p)
    var same: any[] = []
    var all = d.body.querySelectorAll('*')
    for (var i = 0; i < all.length; i++) {
      var t = texts.get(all[i])
      if (t === undefined) { t = textOf(all[i]); texts.set(all[i], t) }
      if (t === want) same.push(all[i])
    }
    // The deepest: an element whose child has the same text stands for the child.
    same = same.filter(function (a: any) { return !same.some(function (b: any) { return b !== a && a.contains(b) }) })
    if (same.length === 1) return same[0]
    if (same.length === 0 || !p.near) return kept(el, p)
    var best: any = null, bestAt = Infinity
    for (var j = 0; j < same.length; j++) {
      var r = same[j].getBoundingClientRect()
      var dx = r.left + g.scrollX - p.near[0], dy = r.top + g.scrollY - p.near[1]
      var at = dx * dx + dy * dy
      if (at < bestAt) { bestAt = at; best = same[j] }
    }
    return best
  }
  function measure() {
    frame = 0
    var texts = new Map()
    var w = Math.max(d.documentElement.scrollWidth, 1), h = Math.max(d.documentElement.scrollHeight, 1)
    var places: any[] = []
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i]
      if (p.kind === 'area') {
        var a = p.area
        places.push({ key: p.key, rect: [a[0] * w - g.scrollX, a[1] * h - g.scrollY, a[2] * w, a[3] * h] })
        if (reveal === p.key && revealed !== p.key) { revealed = p.key; g.scrollTo(0, Math.max(0, a[1] * h - g.innerHeight / 3)) }
        continue
      }
      var el = find(p, texts)
      if (!el) { places.push({ key: p.key, lost: true }); continue }
      if (reveal === p.key && revealed !== p.key) { revealed = p.key; el.scrollIntoView({ block: 'center' }) }
      var r = el.getBoundingClientRect()
      places.push({ key: p.key, rect: [r.left, r.top, r.width, r.height] })
    }
    // Only when something moved: an animated page would otherwise report the same every frame.
    var said = JSON.stringify(places)
    if (said === sent) return
    sent = said
    g.parent.postMessage({ type: PLACES, places: places }, '*')
  }
  function schedule() { if (!frame && parts.length) frame = g.requestAnimationFrame(measure) }
  g.addEventListener('message', function (e: any) {
    if (e.source !== g.parent) return
    var m = e.data
    if (!m || m.type !== PINS || !Array.isArray(m.parts)) return
    parts = m.parts.slice(0, 200)
    sent = ''
    reveal = typeof m.reveal === 'number' ? m.reveal : null
    if (reveal === null) revealed = null
    schedule()
  })
  g.addEventListener('scroll', schedule, true)
  g.addEventListener('resize', schedule)
  g.addEventListener('load', schedule)
  try {
    new g.MutationObserver(schedule).observe(d.documentElement, { childList: true, subtree: true, characterData: true })
  } catch (e) {}
}
/* eslint-enable */

/** The pin script as the page runs it. */
export const ARTEFACT_PAGE_PIN_SCRIPT =
  `try{(${pagePinScript.toString()})(${JSON.stringify(ARTEFACT_PAGE_PINS_MESSAGE)},${JSON.stringify(ARTEFACT_PAGE_PLACES_MESSAGE)},${PAGE_PIN_TEXT_CLOSE})}catch(e){}`
