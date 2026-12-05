import { useEffect, useState, type RefObject } from 'react'
import { leavesRoom } from './slotState'

/**
 * Whether the main view leaves room for a docked panel (P14), measured on the screen column. The answer is the width
 * the main view would have with the panel docked, so it does not flap as the panel comes and goes. Without a layout to
 * measure (no `ResizeObserver`, a hidden column) it keeps its last answer, at first that there is room.
 */
export function useRoomForPanel(column: RefObject<HTMLElement | null> | undefined, dockedNow: RefObject<boolean>): boolean {
  const [room, setRoom] = useState(true)

  useEffect(() => {
    const el = column?.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const width = el.getBoundingClientRect().width
      if (width > 0) setRoom(leavesRoom(width, dockedNow.current))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [column])

  return room
}
