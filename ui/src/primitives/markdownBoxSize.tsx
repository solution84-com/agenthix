import { useEffect, useLayoutEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { FOCUS_RING_INSET } from './controlStyles'

/** The fewest pixels a box may be dragged to: a few lines. */
export const MIN_BOX_HEIGHT = 96
/** What the window leaves for the page's bar and the box's own bars. */
const WINDOW_ROOM = 220
const STEP = 24

const storeKey = (key: string) => `agenthix.markdownBoxHeight.${key}`

function readHeight(key: string): number | null {
  try {
    const n = Number(localStorage.getItem(storeKey(key)))
    return Number.isFinite(n) && n >= MIN_BOX_HEIGHT ? n : null
  } catch {
    return null
  }
}

const clamp = (h: number) => Math.round(Math.max(MIN_BOX_HEIGHT, Math.min(h, Math.max(MIN_BOX_HEIGHT, window.innerHeight - WINDOW_ROOM))))

/**
 * A box's height, dragged by its grip and remembered on this device under `key`; until it is dragged, `initial` (a CSS
 * length, such as `50vh`).
 */
export function useRememberedHeight(key: string, initial: string) {
  const [height, setHeight] = useState<number | null>(() => readHeight(key))
  const keep = (h: number) => {
    const next = clamp(h)
    setHeight(next)
    try { localStorage.setItem(storeKey(key), String(next)) } catch { /* a private window keeps it for the page only */ }
  }
  const style: CSSProperties = { height: height === null ? initial : `${height}px`, maxHeight: `max(${MIN_BOX_HEIGHT}px, calc(100dvh - ${WINDOW_ROOM}px))` }
  return { style, keep }
}

/**
 * The grip at a box's foot: dragged, or moved with the arrow keys, it sets the box's height. `box` is the element whose
 * height it changes.
 */
export function ResizeGrip({ box, onResize }: { box: RefObject<HTMLElement | null>; onResize: (height: number) => void }) {
  const start = (e: PointerEvent<HTMLDivElement>) => {
    const el = box.current
    if (!el) return
    e.preventDefault()
    const y0 = e.clientY
    const h0 = el.getBoundingClientRect().height
    const target = e.currentTarget
    target.setPointerCapture?.(e.pointerId)
    const move = (m: globalThis.PointerEvent) => onResize(h0 + m.clientY - y0)
    const end = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end) }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', end)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const h = box.current?.getBoundingClientRect().height ?? 0
    if (e.key === 'ArrowUp') { e.preventDefault(); onResize(h - STEP) }
    if (e.key === 'ArrowDown') { e.preventDefault(); onResize(h + STEP) }
  }
  return (
    <div
      role="separator" aria-orientation="horizontal" aria-label="Drag to resize the box" tabIndex={0}
      onPointerDown={start} onKeyDown={key}
      className={`flex h-3 cursor-row-resize touch-none items-center justify-center ${FOCUS_RING_INSET}`}
    >
      <span aria-hidden className="h-1 w-8 rounded-full bg-border-strong" />
    </div>
  )
}

/** The nearest element that scrolls: the content area the page sits in. */
function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let at = el?.parentElement ?? null; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if (overflowY === 'auto' || overflowY === 'scroll') return at
  }
  return null
}

/**
 * Where an expanded box goes: over the content area it sits in, from under the page's bar to the window's foot, kept in
 * step as the window changes. Null while it isn't expanded.
 */
export function useContentArea(anchor: RefObject<HTMLElement | null>, expanded: boolean): CSSProperties | null {
  const [rect, setRect] = useState<CSSProperties | null>(null)
  useLayoutEffect(() => {
    if (!expanded) { setRect(null); return }
    const area = scrollerOf(anchor.current)
    const measure = () => {
      const r = area?.getBoundingClientRect() ?? { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height })
    }
    measure()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (area) watch?.observe(area)
    window.addEventListener('resize', measure)
    return () => { watch?.disconnect(); window.removeEventListener('resize', measure) }
  }, [expanded, anchor])
  return rect
}

/** The keys that save or send, as this device writes them. */
export function submitKeys(): string {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl+↵'
}

/** Esc while it is expanded only brings it back to its place; it never cancels. */
export function useEscapeShrinks(expanded: boolean, shrink: () => void) {
  useEffect(() => {
    if (!expanded) return
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      shrink()
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [expanded, shrink])
}
