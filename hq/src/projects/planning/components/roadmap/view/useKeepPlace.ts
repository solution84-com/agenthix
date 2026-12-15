import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * Keeps what the person was looking at where it was while `layout` changes the width, and so the height, of what is above it
 * (roadmap.md RD5a). Answers what to call just before: it notes the first thing in sight that can be opened.
 */
export function useKeepPlace(scroller: RefObject<HTMLElement | null>, layout: unknown): () => void {
  const held = useRef<{ el: Element; top: number } | null>(null)
  useLayoutEffect(() => {
    const at = held.current, box = scroller.current
    held.current = null
    if (at && box && at.el.isConnected) box.scrollTop += at.el.getBoundingClientRect().top - at.top
  }, [scroller, layout])
  return useCallback(() => {
    const box = scroller.current
    // At the top it stays at the top.
    if (!box || box.scrollTop === 0) return
    const from = box.getBoundingClientRect().top
    const el = [...box.querySelectorAll('a[href]')].find(a => a.getBoundingClientRect().top >= from)
    held.current = el ? { el, top: el.getBoundingClientRect().top } : null
  }, [scroller])
}
