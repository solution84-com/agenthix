import { Fragment, useCallback, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { CommentFileState, CommentPart } from '@agenthix/core'
import type { RendererComments } from './rendererComments'
import { CommentPin } from './CommentPin'
import { stackPins, pinLabel, type PlacedPin } from './stackPins'
import { PinCardBox } from './PinCardBox'
import { AREA_INSET } from './FramePins'

/**
 * How a renderer takes part, in its own terms: where a part is drawn now (the elements it covers, or null when it
 * cannot be found: *Unpinned*), and the part a selection from one element to another makes (null when it is
 * none). The layer draws the numbered pins, the outlines and the scroll to a selected part for every renderer alike.
 */
export interface CommentPlacing {
  place: (part: CommentPart, fileState: CommentFileState, root: Element) => Element[] | null
  pick: (from: Element, to: Element) => CommentPart | null
  /** An area drawn by a drag, from one point to another on the screen: for a renderer whose anchor is an area. */
  pickArea?: (from: { x: number; y: number }, to: { x: number; y: number }) => CommentPart | null
  /** The drawn picture an area's fractions are of, on the screen: the box being dragged is drawn over it. */
  surfaceBox?: () => DOMRect | null
}

type Box = { top: number; left: number; width: number; height: number }

function boxOf(elements: Element[], origin: DOMRect, scroll: { top: number; left: number }): Box | null {
  const rects = elements.map(e => e.getBoundingClientRect()).filter(r => r.width > 0 || r.height > 0)
  if (rects.length === 0) return null
  const top = Math.min(...rects.map(r => r.top))
  const left = Math.min(...rects.map(r => r.left))
  const bottom = Math.max(...rects.map(r => r.bottom))
  const right = Math.max(...rects.map(r => r.right))
  return { top: top - origin.top + scroll.top, left: left - origin.left + scroll.left, width: right - left, height: bottom - top }
}

const OUTLINE = 'pointer-events-none absolute rounded-sm outline-2 -outline-offset-1'

const OWN = '[data-testid="comment-pin"], [data-testid="comment-outline"], [data-testid="comment-picked"], [data-testid="comment-dragging"], [data-testid="comment-card"]'
/** One of the layer's own pins or outlines, or inside one. */
const isOwn = (node: Node): boolean => {
  const el = node instanceof Element ? node : node.parentElement
  return !!el?.closest(OWN)
}

/**
 * A renderer's content with Comments mode over it (the unit's comments spec, *the part and re-finding it*, section 1,
 * and *Screens*): a numbered pin beside each open comment's part, comments at one spot stacked as one pin with a count,
 * the selected comment's part outlined and scrolled to, and, while ＋ Add is picking, a press (or a drag from one part
 * to another) in the content picking a part, outlined with a dashed line until it is added. Without `comments` it
 * draws the content alone.
 */
export function CommentLayer({ comments, placing, children }: {
  comments: RendererComments | undefined
  placing: CommentPlacing
  children: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const [pins, setPins] = useState<PlacedPin[]>([])
  const [selectedBox, setSelectedBox] = useState<Box | null>(null)
  const [pickedBox, setPickedBox] = useState<Box | null>(null)
  const [dragBox, setDragBox] = useState<Box | null>(null)
  const lostKey = useRef('')
  const from = useRef<Element | null>(null)
  const fromPoint = useRef<{ x: number; y: number } | null>(null)
  const revealed = useRef<string | null>(null)

  const measure = useCallback(() => {
    const el = root.current
    if (!el || !comments) return
    const origin = el.getBoundingClientRect()
    const scroll = { top: 0, left: 0 }
    const placed: PlacedPin[] = []
    const lost: string[] = []
    let selected: Box | null = null
    for (const pin of comments.pins) {
      const elements = placing.place(pin.part, pin.fileState, el)
      // Null: not found (Unpinned). Empty: found, but not drawn now (folded, or past what was read): no pin.
      if (!elements) { lost.push(pin.id); continue }
      const box = elements.length > 0 ? boxOf(elements, origin, scroll) : null
      if (!box) continue
      // An area's pin sits on the area, inside its corner; any other part's is in the gutter, level with it.
      placed.push(pin.part.kind === 'area' ? { ...pin, top: box.top + AREA_INSET, left: box.left + AREA_INSET, free: true } : { ...pin, top: box.top, left: box.left })
      if (pin.id === comments.selected) {
        selected = box
        if (revealed.current !== pin.id) {
          revealed.current = pin.id
          const first = elements[0] as Element & { scrollIntoView?: (o: ScrollIntoViewOptions) => void }
          first.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        }
      }
    }
    if (!comments.selected) revealed.current = null
    const picked = comments.picked ? placing.place(comments.picked, 'same', el) : null
    setPins(placed)
    setSelectedBox(selected)
    setPickedBox(picked && picked.length > 0 ? boxOf(picked, origin, scroll) : null)
    const key = lost.join('\n')
    if (key !== lostKey.current) {
      lostKey.current = key
      comments.onLost(lost)
    }
  }, [comments, placing])

  useLayoutEffect(() => {
    measure()
    const el = root.current
    if (!el || !comments) return
    const observers: { disconnect: () => void }[] = []
    if (typeof ResizeObserver !== 'undefined') {
      const resized = new ResizeObserver(() => measure())
      resized.observe(el)
      observers.push(resized)
    }
    // The content can move without changing size (a table sorted, a block folded): measured again after it, once a
    // frame. The layer's own pins and outlines are left out, or drawing them would measure again for ever.
    if (typeof MutationObserver !== 'undefined') {
      let frame = 0
      const changed = new MutationObserver(records => {
        const moved = records.some(r => !isOwn(r.target) && (r.type === 'characterData' || [...r.addedNodes, ...r.removedNodes].some(n => !isOwn(n))))
        if (!moved) return
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure() })
      })
      changed.observe(el, { childList: true, subtree: true, characterData: true })
      observers.push({ disconnect: () => { changed.disconnect(); cancelAnimationFrame(frame) } })
    }
    return () => { for (const o of observers) o.disconnect() }
  }, [measure, comments])

  if (!comments) return <>{children}</>

  const partAt = (e: PointerEvent): Element | null => (e.target instanceof Element ? e.target : null)
  const onDown = (e: PointerEvent) => {
    if (!comments.picking) return
    from.current = partAt(e)
    fromPoint.current = { x: e.clientX, y: e.clientY }
    // A drag that leaves the layer still ends here, so it never stays half begun.
    if (placing.pickArea) (e.currentTarget as Element & { setPointerCapture?: (id: number) => void }).setPointerCapture?.(e.pointerId)
  }
  // While dragging, the box that would be picked is drawn: the area the drag makes, as it is now.
  const onMove = (e: PointerEvent) => {
    if (!comments.picking || !from.current || !fromPoint.current || !placing.pickArea || !placing.surfaceBox) return
    const part = placing.pickArea(fromPoint.current, { x: e.clientX, y: e.clientY })
    const surface = placing.surfaceBox()
    const el = root.current
    if (!part || part.kind !== 'area' || !surface || !el) { setDragBox(null); return }
    const origin = el.getBoundingClientRect()
    const [l, t, w, h] = part.area
    setDragBox({ left: surface.left - origin.left + l * surface.width, top: surface.top - origin.top + t * surface.height, width: w * surface.width, height: h * surface.height })
  }
  const endDrag = () => {
    from.current = null
    fromPoint.current = null
    setDragBox(null)
  }
  const onUp = (e: PointerEvent) => {
    if (!comments.picking || !from.current) return
    const to = partAt(e) ?? from.current
    const part = placing.pickArea && fromPoint.current
      ? placing.pickArea(fromPoint.current, { x: e.clientX, y: e.clientY })
      : placing.pick(from.current, to)
    endDrag()
    if (part) {
      e.preventDefault()
      comments.onPick(part)
    }
  }

  return (
    <div
      ref={root}
      data-testid="comment-layer"
      data-picking={comments.picking ? 'true' : undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={endDrag}
      // While picking, a press picks: a link or a fold in the file does not also act on it.
      onClickCapture={e => { if (comments.picking && !(e.target instanceof Element && e.target.closest('[data-testid="comment-pin"], [data-testid="comment-card"]'))) { e.preventDefault(); e.stopPropagation() } }}
      // Otherwise a press on the file, away from the pins and the card, lets go of the chosen comment.
      onClick={e => { if (!comments.picking && comments.selected && !(e.target instanceof Element && e.target.closest(OWN))) comments.onDeselect?.() }}
      className={`relative pl-8 ${comments.picking ? 'cursor-crosshair select-none' : ''}`}
    >
      {children}
      {selectedBox && <span aria-hidden data-testid="comment-outline" className={`${OUTLINE} outline-solid outline-text-primary`} style={selectedBox} />}
      {pickedBox && !dragBox && <span aria-hidden data-testid="comment-picked" className={`${OUTLINE} outline-dashed outline-text-secondary`} style={pickedBox} />}
      {dragBox && <span aria-hidden data-testid="comment-dragging" className={`${OUTLINE} outline-dashed outline-text-secondary`} style={dragBox} />}
      {stackPins(pins).map(stack => {
        const card = comments.card && stack.ids.includes(comments.card.ids[0] ?? '') ? comments.card : null
        return (
          <Fragment key={stack.ids.join(' ')}>
            <CommentPin
              placed={stack.free}
              stack={stack}
              selected={stack.ids.includes(comments.selected ?? '')}
              onPress={() => comments.onPinPress(stack.ids)}
            />
            {card && <PinCardBox pin={{ top: stack.top, left: stack.free ? stack.left : 32 }} label={pinLabel(stack)}>{card.node}</PinCardBox>}
          </Fragment>
        )
      })}
    </div>
  )
}
