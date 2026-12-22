import { useEffect, useRef, type RefObject } from 'react'

const lost = (drawer: HTMLElement) => {
  const at = document.activeElement
  return !at || at === document.body || drawer.contains(at)
}

/**
 * Keyboard focus for the phone's drawer (usability-2 M1): it moves into the drawer when it opens and whenever its
 * layer changes, onto the drawer itself, the one element that stays while a layer's Loading… gives way to its read.
 * Going back a layer puts it on what opened that layer (`returnTo`, a selector), as soon as that is drawn; and where
 * the control that had it is taken away by what it did (Try again), it stays in the drawer. Closing gives it back to
 * what opened the drawer (☰), where it is still on the page and focus has not moved on.
 */
export function useDrawerFocus(drawer: RefObject<HTMLElement | null>, open: boolean, view: string, returnTo: RefObject<string | null>) {
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const el = drawer.current
    if (!el) return
    if (open) {
      const at = document.activeElement
      if (!opener.current && at instanceof HTMLElement && !el.contains(at)) opener.current = at
      return
    }
    const back = opener.current
    opener.current = null
    returnTo.current = null
    if (back?.isConnected && lost(el)) back.focus({ preventScroll: true })
  }, [drawer, open, returnTo])

  useEffect(() => {
    const el = drawer.current
    if (!open || !el) return
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
    const keep = () => {
      const at = document.activeElement
      // On a control of the drawer, or in a dialog opened from it: the person's own place.
      if (at && at !== document.body && at !== el) { returnTo.current = null; return }
      const from = returnTo.current ? el.querySelector<HTMLElement>(returnTo.current) : null
      if (from) { returnTo.current = null; from.focus() }
      else if (at !== el) el.focus({ preventScroll: true })
    }
    keep()
    const drawn = new MutationObserver(keep)
    drawn.observe(el, { childList: true, subtree: true })
    return () => drawn.disconnect()
  }, [drawer, open, view, returnTo])
}
