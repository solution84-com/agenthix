import { useCallback, useEffect, useRef, type MouseEvent } from 'react'

/** Long enough for a press to be answered and the page read again. */
const WAIT_MS = 10_000

/**
 * Keeps a keyboard's place on a page whose buttons go once pressed (Turn on, Delete, Restore, Try again): when the
 * pressed one leaves and nothing else has the focus, the heading takes it. Spread `area` on the page's element, and
 * give `heading` to its heading with `tabIndex={-1}`. A press in a dialog the page opened counts, since React's events
 * go through a portal. It watches the document, not this component's own drawing, since a part of the page may be drawn
 * again alone.
 */
export function useFocusKept<T extends HTMLElement>() {
  const heading = useRef<T>(null)
  const stop = useRef<(() => void) | null>(null)
  const watch = useCallback(() => {
    stop.current?.()
    const seen = new MutationObserver(() => {
      const at = document.activeElement
      if (!at || at === document.body) heading.current?.focus({ preventScroll: true })
    })
    seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
    const timer = setTimeout(() => stop.current?.(), WAIT_MS)
    stop.current = () => { seen.disconnect(); clearTimeout(timer); stop.current = null }
  }, [])
  useEffect(() => () => stop.current?.(), [])
  return { heading, area: { onClickCapture: (e: MouseEvent) => { if ((e.target as Element).closest('button')) watch() } } }
}
