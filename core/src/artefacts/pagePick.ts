/**
 * A part proposed from inside a page (the unit's comments spec, section 7; security rules 11 to 13). Three windows take
 * part, and each passes on only what it must:
 *
 * - **hq's viewer** tells the wrapper whether ＋ Add is picking (`ARTEFACT_PAGE_PICKING_MESSAGE`, to the files origin).
 *   While it is, it outlines with its own element over the frame what the pointer is on (`ARTEFACT_PAGE_POINTING_MESSAGE`):
 *   the element under it, or the box being dragged. That is a rectangle alone, so a page that reports a wrong one can
 *   misplace the outline, and nothing more; what is picked is the pick, quoted on hq's Add form as it will be posted.
 * - **The wrapper** (`pageServing.ts`) keeps that flag, set only by its parent on hq's origin, and tells the page. A
 *   pick from the page's frame is passed on to hq only while the flag is set, rebuilt field by field: an element's
 *   selector, text and position, or an area's four fractions. Anything else the page put in the message is dropped.
 * - **The page**: the platform's pick script (`pagePickScript`, put in by the relay beside the guard) turns a press on
 *   an element, or a drag over the page, into a pick while it is told the viewer is picking. It runs in the page's own
 *   realm, so the page's code can post anything; the wrapper and the viewer are where the rule is kept.
 *
 * The viewer reads the pick once more with core's `readCommentPart` and takes it only from the wrapper's window, on
 * the files address, while it is picking. No message carries words, a press of Add or Send, or a state.
 */
import { readCommentPart, type CommentPart } from '../comments/commentParts.js'

/** The wrapper to hq's viewer (and the page to the wrapper): where the person pointed. */
export const ARTEFACT_PAGE_PICK_MESSAGE = 'agenthix:comment-pick'
/** hq's viewer to the wrapper (and the wrapper to the page): whether ＋ Add is picking. */
export const ARTEFACT_PAGE_PICKING_MESSAGE = 'agenthix:comment-picking'
/** The page to the wrapper (and the wrapper to hq's viewer), while picking: where the pointer's outline goes, or none. */
export const ARTEFACT_PAGE_POINTING_MESSAGE = 'agenthix:comment-pointing'

type Rect = [number, number, number, number]
const POINT_LIMIT = 1e7
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= POINT_LIMIT

/**
 * What a pointing message says, in the frame's own coordinates (left, top, width, height): `rect: null` when the pointer
 * is on nothing; null for anything not exactly that message.
 */
export function readPagePointingMessage(data: unknown): { rect: Rect | null } | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { type?: unknown; rect?: unknown }
  if (m.type !== ARTEFACT_PAGE_POINTING_MESSAGE) return null
  if (m.rect === null) return { rect: null }
  if (!Array.isArray(m.rect) || m.rect.length !== 4 || !m.rect.every(finite)) return null
  const [x, y, w, h] = m.rect as number[]
  return w < 0 || h < 0 ? null : { rect: [x, y, w, h] }
}

export type PagePickedPart = Extract<CommentPart, { kind: 'element' | 'area' }>

/** The part a pick message proposes, or null for anything else: only an element's or an area's, within the caps. */
export function readPagePickMessage(data: unknown): PagePickedPart | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as Record<string, unknown>
  if (m.type !== ARTEFACT_PAGE_PICK_MESSAGE) return null
  const part = readCommentPart(m.part)
  return part && (part.kind === 'element' || part.kind === 'area') ? part : null
}

export function pagePickingMessage(picking: boolean): { type: typeof ARTEFACT_PAGE_PICKING_MESSAGE; picking: boolean } {
  return { type: ARTEFACT_PAGE_PICKING_MESSAGE, picking }
}

/*
 * The pick script, run in the page as plain script (its source is put in the page, as `resourceHintGuard`'s is), with
 * the two message types as its arguments. While picking: a press on an element proposes that element (a selector by
 * its place in the document, its text, where it sat); a drag proposes an area, as fractions of the whole page; and the
 * press does nothing else in the page (a link is not followed, the page's own handlers are not reached). It is
 * registered before the guard's link handler, so a press while picking is never taken as a link. While picking it also
 * says, once a frame at most and only when it moved, where the element under the pointer is drawn, or the box being
 * dragged, so hq's viewer can outline it before the pick.
 */
/* eslint-disable */
function pagePickScript(PICK: string, PICKING: string, POINTING: string) {
  // Core has no DOM types: the page's globals are read from globalThis.
  var g: any = globalThis
  var d: any = g.document
  var picking = false
  var from: any = null
  var at: any = null
  var said = ''
  var frame = 0
  g.addEventListener('message', function (e: any) {
    if (e.source !== g.parent) return
    var m = e.data
    if (m && m.type === PICKING && typeof m.picking === 'boolean') {
      picking = m.picking
      from = null
      at = null
      said = ''
      if (d.documentElement) d.documentElement.style.cursor = picking ? 'crosshair' : ''
    }
  })
  function point(rect: any) {
    var s = JSON.stringify(rect)
    if (s === said) return
    said = s
    g.parent.postMessage({ type: POINTING, rect: rect }, '*')
  }
  function pointNow() {
    frame = 0
    if (!picking) return
    if (!at) { point(null); return }
    if (from) {
      var ax = from.x - g.scrollX, ay = from.y - g.scrollY
      point([Math.min(ax, at.x), Math.min(ay, at.y), Math.abs(at.x - ax), Math.abs(at.y - ay)])
      return
    }
    var el = at.target && at.target.nodeType === 1 ? at.target : null
    if (!el) { point(null); return }
    var r = el.getBoundingClientRect()
    point([r.left, r.top, r.width, r.height])
  }
  function pointSoon() { if (!frame) frame = g.requestAnimationFrame(pointNow) }
  g.addEventListener('pointermove', function (e: any) {
    if (!picking) return
    at = { x: e.clientX, y: e.clientY, target: e.target }
    pointSoon()
  }, true)
  // Out of the page: a pointer that leaves the document goes out with nothing it goes into.
  g.addEventListener('pointerout', function (e: any) { if (picking && !e.relatedTarget) { at = null; pointSoon() } }, true)
  g.addEventListener('scroll', function () { if (picking && !from) { at = null; pointSoon() } }, true)
  function selectorOf(el: any) {
    var parts: string[] = []
    while (el && el.nodeType === 1 && el !== d.documentElement) {
      var tag = String(el.tagName).toLowerCase()
      var n = 1
      for (var s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === el.tagName) n++
      parts.unshift(tag + ':nth-of-type(' + n + ')')
      el = el.parentElement
    }
    return parts.length ? 'html > ' + parts.join(' > ') : 'html'
  }
  function post(part: any) { g.parent.postMessage({ type: PICK, part: part }, '*') }
  function stop(e: any) { e.preventDefault(); e.stopImmediatePropagation() }
  g.addEventListener('pointerdown', function (e: any) {
    if (!picking) return
    stop(e)
    from = { x: e.pageX, y: e.pageY }
  }, true)
  g.addEventListener('pointerup', function (e: any) {
    if (!picking || !from) return
    stop(e)
    var a = from
    from = null
    at = { x: e.clientX, y: e.clientY, target: e.target }
    pointSoon()
    var w = Math.max(d.documentElement.scrollWidth, 1)
    var h = Math.max(d.documentElement.scrollHeight, 1)
    if (Math.abs(e.pageX - a.x) < 6 && Math.abs(e.pageY - a.y) < 6) {
      var el = e.target && e.target.nodeType === 1 ? e.target : null
      if (!el) return
      var text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1000)
      post({ kind: 'element', element: selectorOf(el), text: text, near: [Math.round(a.x), Math.round(a.y)] })
      return
    }
    var f = function (v: number) { return Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000 }
    var l = f(Math.min(a.x, e.pageX) / w), t = f(Math.min(a.y, e.pageY) / h)
    var r = f(Math.max(a.x, e.pageX) / w), b = f(Math.max(a.y, e.pageY) / h)
    if (r > l && b > t) post({ kind: 'area', area: [l, t, Math.round((r - l) * 10000) / 10000, Math.round((b - t) * 10000) / 10000] })
  }, true)
  ;['click', 'mousedown', 'mouseup', 'auxclick', 'dblclick', 'contextmenu'].forEach(function (type) {
    g.addEventListener(type, function (e: any) { if (picking) stop(e) }, true)
  })
}
/* eslint-enable */

/** The pick script as the page runs it. */
export const ARTEFACT_PAGE_PICK_SCRIPT =
  `try{(${pagePickScript.toString()})(${JSON.stringify(ARTEFACT_PAGE_PICK_MESSAGE)},${JSON.stringify(ARTEFACT_PAGE_PICKING_MESSAGE)},${JSON.stringify(ARTEFACT_PAGE_POINTING_MESSAGE)})}catch(e){}`
