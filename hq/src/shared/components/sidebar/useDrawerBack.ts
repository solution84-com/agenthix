import { useEffect, useRef } from 'react'
import { NavigationType, useLocation, useNavigate, useNavigationType, type Location } from 'react-router'

/** Marks, in a location's state, the entry the open drawer added: the one the system back takes away. */
const MARK = 'phoneDrawer'

const isMarked = (state: unknown): boolean => typeof state === 'object' && state !== null && (state as Record<string, unknown>)[MARK] === true
const marked = (state: unknown) => ({ ...(typeof state === 'object' && state !== null ? state : {}), [MARK]: true })
const here = (l: Location) => `${l.pathname}${l.search}${l.hash}`
/** Where the browser's router keeps an entry's place in the tab's history; a memory router keeps none. */
const entryIndex = (): number | null => {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : null
}

/**
 * The system back gesture goes back one layer of the phone's drawer (places.md L17b), as ‹ back and Esc do. While the
 * drawer is open the page has one more entry in the tab's history, at the same address; going back takes it away, the
 * drawer goes back a layer, and while it is still open the entry is added again.
 *
 * However the drawer closes (✕, the dimmed page, a choice in it that goes elsewhere or stays) its entry is left where
 * it is: taking it away would race a choice's own move. Once closed, the page before is still one back away. Back from
 * the entry, onto the same page beneath it, carries on back; back or forward onto it, from a page chosen in the drawer,
 * steps over it. A choice that writes the same address over it keeps it marked.
 *
 * `deep`: whether going back leaves the drawer open (a place's layer or a switcher is shown). `back`: goes back one layer.
 */
export function useDrawerBack(open: boolean, deep: boolean, back: () => void): void {
  const navigate = useNavigate()
  const location = useLocation()
  const action = useNavigationType()
  const now = useRef({ open, deep, back, location })
  now.current = { open, deep, back, location }
  const index = useRef(entryIndex())
  const before = useRef(location)
  /** The location the page opened on, which a router reports as a pop: no step of the person's. */
  const first = useRef<string | null>(location.key)
  /** A step the drawer took itself, over its own entry: not the person's. */
  const passing = useRef(false)
  /** The drawer's entry is in the history, but React, which draws a move when it has time, has not drawn it yet. */
  const undrawn = useRef(false)

  // A back made before the entry was drawn ends on the page already drawn: nothing changes for the effect below to see,
  // so it is answered here, by the history itself.
  useEffect(() => {
    const onPop = () => {
      if (!undrawn.current || entryIndex() !== index.current) return
      undrawn.current = false
      const { open: isOpen, deep: staysOpen, back: goBack, location: at } = now.current
      if (!isOpen) {
        passing.current = true
        navigate(-1)
        return
      }
      goBack()
      if (staysOpen) {
        undrawn.current = true
        navigate(here(at), { state: marked(at.state) })
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [navigate])

  useEffect(() => {
    const [from, to] = [index.current, entryIndex()]
    const was = before.current
    index.current = to
    before.current = location
    if (first.current === location.key) return
    first.current = null
    const forward = from !== null && to !== null && to > from
    const ownEntry = isMarked(was.state) || undrawn.current
    undrawn.current = false

    // The same address written over the drawer's entry (a choice of the page already open): it stays the drawer's.
    if (action === NavigationType.Replace) {
      if (ownEntry && !isMarked(location.state) && here(was) === here(location)) {
        navigate(here(location), { replace: true, state: marked(location.state) })
        // Under a data router the mark lands a moment later, and a back before it is still from the drawer's entry.
        before.current = { ...location, state: marked(location.state) }
      }
      return
    }
    if (action !== NavigationType.Pop) return
    if (passing.current) { passing.current = false; return }
    const { open: isOpen, deep: staysOpen, back: goBack } = now.current
    if (isOpen) {
      if (isMarked(location.state)) return
      goBack()
      if (staysOpen) {
        undrawn.current = true
        navigate(here(location), { state: marked(location.state) })
      }
      return
    }
    if (isMarked(location.state)) {
      // Onto the entry from a page chosen in the drawer: the same page as beneath it, so stepped over.
      passing.current = true
      navigate(forward ? 1 : -1)
    } else if (ownEntry && !forward) {
      // Back from the entry of a drawer closed without moving: onto the same page, so on to the one before.
      passing.current = true
      navigate(-1)
    }
    // Only a new entry is read: the rest is read through `now` and `before`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])

  // Last, so an entry added in the same draw as a move is not taken for one already drawn.
  useEffect(() => {
    const at = now.current.location
    if (open && !isMarked(at.state)) {
      undrawn.current = true
      navigate(here(at), { state: marked(at.state) })
    }
  }, [open, navigate])
}
