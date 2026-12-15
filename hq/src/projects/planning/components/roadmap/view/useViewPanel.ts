import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useDockWidth } from '../../../../../dock/useDockWidth'
import { FIRST_VIEW, readKeptView, roomToDock, viewPlace, writeKeptView, type KeptView, type ViewPlace } from './viewPanelState'

export interface ViewPanelState {
  place: ViewPlace
  /** Whether there is room to dock it. */
  room: boolean
  /** Set by `open` for the panel to take the focus as it comes, and unset by it. */
  takesFocus: RefObject<boolean>
  open: () => void
  close: () => void
  /** A press outside it, or Esc. */
  putAway: () => void
  dock: () => void
  undock: () => void
}

function read(): KeptView {
  try { return readKeptView(window.localStorage) } catch { return FIRST_VIEW }
}

/** The View panel's place, the same on every roadmap and kept in this browser. `frame`: what the roadmap and the panel share. `onMoves`: told before it changes. */
export function useViewPanel(frame: RefObject<HTMLElement | null>, onMoves: () => void): ViewPanelState {
  const [kept, setKept] = useState(read)
  const [sheet, setSheet] = useState(false)
  const [room, setRoom] = useState(true)
  const phone = useDockWidth() === 'narrow'
  const now = useRef(kept), takesFocus = useRef(false), moves = useRef(onMoves)
  moves.current = onMoves
  const keep = useCallback((change: Partial<KeptView>) => {
    moves.current()
    now.current = { ...now.current, ...change }
    setKept(now.current)
    try { writeKeptView(window.localStorage, now.current) } catch { /* private window: the choice lasts this visit */ }
  }, [])
  useLayoutEffect(() => {
    const el = frame.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => setRoom(roomToDock(el.getBoundingClientRect().width))
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [frame])
  useEffect(() => { if (room && kept.away) keep({ away: false }) }, [room, kept.away, keep])
  return {
    place: viewPlace(kept, { phone, room, sheet }), room, takesFocus,
    open: () => { takesFocus.current = true; if (phone) setSheet(true); else keep({ open: true, away: false }) },
    close: () => (phone ? setSheet(false) : keep({ open: false, away: false })),
    putAway: () => (phone ? setSheet(false) : keep(kept.docked && !room ? { away: true } : { open: false })),
    dock: () => keep({ docked: true, away: false }), undock: () => keep({ docked: false }),
  }
}
