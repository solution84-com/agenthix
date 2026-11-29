/**
 * Comments mode in the PDF viewer (the unit's comments spec, *the part and re-finding it*, section 1): while hq's page
 * says ＋ Add is picking, a drag over a page proposes that area of the page, as fractions of it, and a press proposes the
 * whole page; and for each pin hq's page names (an area and its page, under its index), the viewer reports where it is
 * drawn in this frame, again after a scroll, a zoom or a resize, so hq draws its own pins over the frame. Nothing here
 * draws a pin or holds a comment's words. Every message goes only to hq's origin, through `send`.
 */
import type { PdfPinPart, PdfPlace } from '@agenthix/core/pdf-viewer'

type Area = [number, number, number, number]
type Send = (body: { pick: { kind: 'area'; area: Area; page: number } } | { places: PdfPlace[] }) => void

/** A drag shorter than this, either way, is a press. */
const DRAG = 6

const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000

/** The area between two points on one page's box, as fractions of it; null when it is empty. */
export function areaOn(box: { left: number; top: number; width: number; height: number }, a: { x: number; y: number }, b: { x: number; y: number }): Area | null {
  if (box.width <= 0 || box.height <= 0) return null
  const l = round((Math.min(a.x, b.x) - box.left) / box.width)
  const t = round((Math.min(a.y, b.y) - box.top) / box.height)
  const r = round((Math.max(a.x, b.x) - box.left) / box.width)
  const btm = round((Math.max(a.y, b.y) - box.top) / box.height)
  if (r <= l || btm <= t) return null
  return [l, t, Math.round((r - l) * 10000) / 10000, Math.round((btm - t) * 10000) / 10000]
}

/** Where an area of a page is drawn, in the frame's coordinates. */
export function placeOn(box: { left: number; top: number; width: number; height: number }, area: Area): [number, number, number, number] {
  return [box.left + area[0] * box.width, box.top + area[1] * box.height, area[2] * box.width, area[3] * box.height]
}

export class PdfComments {
  private picking = false
  private pins: PdfPinPart[] = []
  private reveal: number | null = null
  private revealed: number | null = null
  private frame = 0
  private sent = ''
  private from: { x: number; y: number; page: HTMLElement } | null = null

  constructor(private readonly pages: HTMLElement, private readonly send: Send) {
    pages.addEventListener('pointerdown', e => this.down(e), true)
    pages.addEventListener('pointerup', e => this.up(e), true)
    pages.addEventListener('click', e => { if (this.picking) { e.preventDefault(); e.stopPropagation() } }, true)
    pages.addEventListener('scroll', () => this.schedule(), { passive: true })
    new ResizeObserver(() => this.schedule()).observe(pages)
    // A zoom resizes every page box: the pins follow.
    new MutationObserver(() => this.schedule()).observe(pages, { attributes: true, attributeFilter: ['style'], subtree: true, childList: true })
  }

  setPicking(on: boolean): void {
    this.picking = on
    this.from = null
    this.pages.classList.toggle('picking', on)
  }

  setPins(pins: PdfPinPart[], reveal: number | null): void {
    const had = this.pins.length > 0
    this.pins = pins
    this.reveal = reveal
    // hq forgets the places when it sends new pins: the next ones are sent whatever they are.
    this.sent = ''
    if (reveal === null) this.revealed = null
    if (pins.length > 0) this.schedule()
    // Told there are none any more: one empty report, then nothing until there are pins again.
    else if (had) { this.sent = ''; this.send({ places: [] }) }
  }

  private boxOf(page: number): HTMLElement | null {
    return this.pages.querySelector<HTMLElement>(`.page[data-index="${page - 1}"]`)
  }

  private down(e: PointerEvent): void {
    if (!this.picking) return
    const page = (e.target as Element | null)?.closest?.('.page') as HTMLElement | null
    if (!page) return
    e.preventDefault()
    e.stopPropagation()
    this.from = { x: e.clientX, y: e.clientY, page }
  }

  private up(e: PointerEvent): void {
    if (!this.picking || !this.from) return
    const { page } = this.from
    const a = this.from
    this.from = null
    e.preventDefault()
    e.stopPropagation()
    const number = Number(page.dataset.index) + 1
    if (!Number.isSafeInteger(number) || number < 1) return
    const box = page.getBoundingClientRect()
    const pressed = Math.abs(e.clientX - a.x) < DRAG && Math.abs(e.clientY - a.y) < DRAG
    const area = pressed ? [0, 0, 1, 1] as Area : areaOn(box, a, { x: e.clientX, y: e.clientY })
    if (area) this.send({ pick: { kind: 'area', area, page: number } })
  }

  private schedule(): void {
    if (!this.frame && this.pins.length > 0) this.frame = requestAnimationFrame(() => this.measure())
  }

  private measure(): void {
    this.frame = 0
    const places: PdfPlace[] = []
    for (const pin of this.pins) {
      const box = this.boxOf(pin.page)
      if (!box) continue
      const rect = placeOn(box.getBoundingClientRect(), pin.area)
      if (this.reveal === pin.key && this.revealed !== pin.key) {
        this.revealed = pin.key
        // The area itself into view, and only when it is not in view already.
        const view = this.pages.getBoundingClientRect()
        if (rect[1] < view.top || rect[1] + Math.min(rect[3], 40) > view.bottom) this.pages.scrollTop += rect[1] - view.top - view.height / 3
      }
      places.push({ key: pin.key, rect })
    }
    // Only when something moved: a page that redraws as it scrolls in would otherwise report the same every frame.
    const said = JSON.stringify(places)
    if (said === this.sent) return
    this.sent = said
    this.send({ places })
  }
}
