import { useEffect, useRef, type RefObject } from 'react'

const lost = (drawer: HTMLElement) => {
  const at = document.activeElement
  return !at || at === document.body || drawer.contains(at)
}

/**
 * Keyboard focus for the phone's drawer (usability-2 M1): it moves into the drawer when it opens and whenever its
 * layer changes, onto the drawer itself, the one element that stays while a layer's Loading… gives way to its read;
 * closing gives it back to what opened the drawer (☰), where it is still on the page and focus has not moved on.
 */
export function useDrawerFocus(drawer: RefObject<HTMLElement | null>, open: boolean, view: string) {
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
    if (back?.isConnected && lost(el)) back.focus({ preventScroll: true })
  }, [drawer, open])

  useEffect(() => {
    const el = drawer.current
    if (open && el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [drawer, open, view])
}
