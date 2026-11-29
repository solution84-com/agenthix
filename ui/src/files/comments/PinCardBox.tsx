import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CARD_WIDTH, placeCard, seenBounds, type CardPlace } from './cardPlacing'

export { CARD_BELOW, CARD_WIDTH } from './cardPlacing'

/**
 * A pin's card placed beside its pin (the reference's 03 A and 05 C): hq's content in a popover under the pin, or
 * above it or beside it where it would not fit, never past what is seen, scrolling inside when it is taller
 * (`placeCard`). Placed again when its content grows (*Show more*), the window changes or what holds it scrolls. A press inside it is the
 * card's own: it never picks a part or reaches the file.
 */
export function PinCardBox({ pin, label, children }: { pin: { top: number; left: number }; label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<CardPlace | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const container = (el.offsetParent ?? el.parentElement) as Element | null
      if (!container) return
      const size = { width: el.offsetWidth || CARD_WIDTH, height: (inner.current?.scrollHeight ?? el.scrollHeight) + (el.offsetHeight - el.clientHeight) }
      const next = placeCard(pin, size, seenBounds(el, container))
      setPlace(was => (was && was.top === next.top && was.left === next.left && was.maxHeight === next.maxHeight ? was : next))
    }
    measure()
    const view = el.ownerDocument.defaultView
    // A scroll of what holds the file (the view bringing the chosen part to the middle, or the person) moves what is
    // seen: placed again once a frame at most.
    let frame = 0
    const soon = () => { if (!frame && view) frame = view.requestAnimationFrame(() => { frame = 0; measure() }) }
    view?.addEventListener('resize', soon)
    view?.addEventListener('scroll', soon, true)
    const grown = typeof ResizeObserver === 'undefined' || !inner.current ? null : new ResizeObserver(soon)
    if (grown && inner.current) grown.observe(inner.current)
    return () => {
      view?.removeEventListener('resize', soon)
      view?.removeEventListener('scroll', soon, true)
      grown?.disconnect()
      if (frame) view?.cancelAnimationFrame(frame)
    }
  }, [pin.top, pin.left])

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={label}
      data-testid="comment-card"
      data-side={place?.side}
      onPointerDown={e => e.stopPropagation()}
      onPointerUp={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      style={place ? { top: place.top, left: place.left, maxHeight: place.maxHeight } : { top: pin.top, left: pin.left, visibility: 'hidden' }}
      className="absolute z-20 w-[330px] max-w-[calc(100%-1rem)] cursor-auto select-text overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover text-left shadow-pop"
    >
      <div ref={inner} className="p-3">{children}</div>
    </div>
  )
}
