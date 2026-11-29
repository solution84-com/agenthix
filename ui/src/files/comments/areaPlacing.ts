import { readArea, type CommentPart } from '@agenthix/core'
import type { CommentPlacing } from './CommentLayer'

/** The attribute on a drawn area's mark: its four fractions, `0.3,0.3,0.3,0.35`. */
export const AREA_ATTR = 'data-area'

export const areaKey = (area: readonly number[]) => area.map(n => n.toFixed(4)).join(',')

/** A drag shorter than this, in pixels, is a press: it picks the whole picture. */
const PRESS = 6

/**
 * An image, or anything drawn as pixels: an area drawn by a drag over it, as fractions of what is drawn (left, top,
 * width, height); a press picks the whole of it. An area is never searched again: after the file changes it is drawn
 * where it was. `surface` is the drawn picture whose box the fractions are of.
 */
export function areaPlacing(surface: () => Element | null): CommentPlacing {
  return {
    place(part, _state, root) {
      if (part.kind !== 'area') return null
      const mark = root.querySelector(`[${AREA_ATTR}="${areaKey(part.area)}"]`)
      return mark ? [mark] : null
    },
    pick: () => null,
    surfaceBox: () => surface()?.getBoundingClientRect() ?? null,
    pickArea(from, to): CommentPart | null {
      const box = surface()?.getBoundingClientRect()
      if (!box || box.width <= 0 || box.height <= 0) return null
      const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000
      const press = Math.abs(to.x - from.x) < PRESS && Math.abs(to.y - from.y) < PRESS
      if (press) {
        const inside = from.x >= box.left && from.x <= box.right && from.y >= box.top && from.y <= box.bottom
        return inside ? { kind: 'area', area: [0, 0, 1, 1] } : null
      }
      const l = clamp((Math.min(from.x, to.x) - box.left) / box.width)
      const t = clamp((Math.min(from.y, to.y) - box.top) / box.height)
      const r = clamp((Math.max(from.x, to.x) - box.left) / box.width)
      const b = clamp((Math.max(from.y, to.y) - box.top) / box.height)
      const area = readArea([l, t, Math.round((r - l) * 10000) / 10000, Math.round((b - t) * 10000) / 10000])
      return area ? { kind: 'area', area } : null
    },
  }
}
