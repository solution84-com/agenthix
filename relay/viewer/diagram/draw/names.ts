/**
 * What a press in Comments mode points at, as the name a comment's part keeps (comments spec, *the part*: a diagram's
 * box or arrow, `{ kind: 'node', node }`, its name in the diagram's source). Only what Mermaid drew is read, and only
 * a name the source holds is proposed; anything else proposes nothing.
 *
 * - A box: its id in the source (`data-id`, or the id Mermaid gave its group, `flowchart-<id>-<n>`); a sequence's
 *   participant by its name.
 * - An arrow has no name of its own: the arrow as the source writes it between its two boxes (`Cart --> Coupon`), or
 *   failing that its label.
 */
import { diagramSourceNames } from '@agenthix/core/diagram-viewer'

// Mermaid prefixes every id with the drawing's own (`diagram`, in `main.ts`).
const GROUP_ID = /^(?:diagram-)?(?:flowchart|state|classId|entity)-(.+)-\d+$/
const EDGE_ID = /^(?:diagram-)?L[_-](.+)[_-]\d+$/
// A box's shape and class written after its id (`Cart[Your cart]`, `Coupon{Coupon?}:::warn`), then the arrow itself.
const SHAPE = String.raw`(?:[\[({>@][^\n]*?[\])}])?(?::::[A-Za-z0-9_-]+)?`
const ARROW = String.raw`\s*(?:[<xo]?(?:-{2,}|={2,}|-\.+-|~{3,})[>xo]?|--\s[^\n]*?\s-->|==\s[^\n]*?\s==>)\s*(?:\|[^|\n]*\|\s*)?`

const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const words = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, ' ').trim()

function boxName(el: Element): string | null {
  const id = el.getAttribute('data-id')
  if (id) return id
  const m = GROUP_ID.exec(el.id)
  return m ? m[1] : null
}

function knownBoxes(svg: Element): Set<string> {
  const names = new Set<string>()
  for (const g of svg.querySelectorAll('g.node')) {
    const name = boxName(g)
    if (name) names.add(name)
  }
  return names
}

/** The two boxes an edge id joins (`L_Cart_Coupon_0`), read against the boxes drawn, since an id may hold `_`. */
function edgeEnds(id: string, boxes: Set<string>): [string, string] | null {
  const m = EDGE_ID.exec(id)
  if (!m) return null
  const inner = m[1]
  for (let i = 1; i < inner.length - 1; i++) {
    if ((inner[i] === '_' || inner[i] === '-') && boxes.has(inner.slice(0, i)) && boxes.has(inner.slice(i + 1))) {
      return [inner.slice(0, i), inner.slice(i + 1)]
    }
  }
  return null
}

/** The arrow as the source writes it, from `from` to `to`, on a line that is not a comment. */
export function arrowInSource(source: string, from: string, to: string): string | null {
  const re = new RegExp(`(?:^|[^A-Za-z0-9_-])(${escape(from)}${SHAPE}${ARROW}${escape(to)})(?=$|[^A-Za-z0-9_-])`)
  for (const line of source.split(/\r?\n/)) {
    if (line.trim().startsWith('%%')) continue
    const m = re.exec(line)
    if (m) return m[1]
  }
  return null
}

const named = (source: string, name: string | null) => (name && diagramSourceNames(source, name) ? name : null)

/** An arrow's line is a pixel or two wide: a press this close to one is a press on it. */
const NEAR_LINE = 8

/** The arrow's line nearest the point, within `NEAR_LINE` pixels, measured along each line. */
function lineNear(svg: Element, at: { x: number; y: number }): Element | null {
  let best: Element | null = null
  let bestDistance = NEAR_LINE
  for (const path of svg.querySelectorAll('[data-edge="true"]')) {
    if (!(path instanceof SVGPathElement)) continue
    const m = path.getScreenCTM()
    const length = path.getTotalLength()
    if (!m || !length) continue
    const step = Math.max(2, length / 200)
    for (let l = 0; l <= length; l += step) {
      const p = path.getPointAtLength(l)
      const d = Math.hypot(m.a * p.x + m.c * p.y + m.e - at.x, m.b * p.x + m.d * p.y + m.f - at.y)
      if (d < bestDistance) {
        bestDistance = d
        best = path
      }
    }
  }
  return best
}

export function nameAt(target: Element, svg: Element, source: string, at?: { x: number; y: number }): string | null {
  // An arrow, pressed on (or beside) its line or on its label (whose inner group carries the arrow's id).
  const box = target.closest('g.node')
  const label = target.closest('g.edgeLabel')
  const line = label ? null : target.closest('[data-edge="true"]') ?? (box || !at ? null : lineNear(svg, at))
  const edgeId = line?.getAttribute('data-id') ?? line?.id ?? label?.querySelector('[data-id]')?.getAttribute('data-id')
  if (line || label) {
    const ends = edgeId ? edgeEnds(edgeId, knownBoxes(svg)) : null
    return named(source, ends ? arrowInSource(source, ends[0], ends[1]) : null) ?? named(source, words(label?.textContent))
  }
  if (box) return named(source, boxName(box))
  // A sequence's participant: its box carries its name; its label is the text drawn on it.
  const actor = target.closest('.actor')
  if (actor) return named(source, actor.getAttribute('name')) ?? named(source, words(actor.textContent))
  const message = target.closest('text.messageText')
  if (message) return named(source, words(message.textContent))
  return null
}
