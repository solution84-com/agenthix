import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'

/** From this many items (spaces, projects) a switcher has a search field: one rule for both. */
export const SWITCHER_SEARCH_FROM = 8

/** Where a switcher opens: under its name ▾ (the breadcrumb, a phone), or to the right of the panel it is in (L6, L9). */
export type SwitcherSide = 'below' | 'right'

export const switcherPlacement = (side: SwitcherSide) =>
  side === 'right' ? 'absolute left-full top-2 ml-2.5' : 'absolute left-0 top-full mt-1'

/**
 * A switcher's open state: Esc closes it and returns focus to its name ▾, and only it (the panel it opened from
 * stays, P11); ↓ on the name opens it. The owner is told when it opens and closes, so a panel can stay open meanwhile.
 */
export function useSwitcherOpen(onOpenChange?: (open: boolean) => void) {
  const [open, setOpenState] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const told = useRef(onOpenChange)
  told.current = onOpenChange
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next)
    told.current?.(next)
  }, [])
  const close = useCallback(() => { setOpen(false); opener.current?.focus() }, [setOpen])
  useEffect(() => {
    if (!open) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setOpen(false)
      opener.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, setOpen])
  useEffect(() => () => { told.current?.(false) }, [])
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' || open) return
    e.preventDefault()
    setOpen(true)
  }
  return { open, setOpen, opener, close, onKeyDown }
}
