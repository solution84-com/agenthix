import { useCallback, useState } from 'react'
import { NAME_DEFAULT_PX } from '@agenthix/ui/timeline'

const KEY = 'timeline-name-width'

function read(): number {
  try {
    const value = Number(window.localStorage.getItem(KEY))
    return Number.isFinite(value) && value > 0 ? value : NAME_DEFAULT_PX
  } catch {
    return NAME_DEFAULT_PX
  }
}

/** How wide a person has made a timeline's names, the same on every project, remembered in this browser. */
export function useNameWidth(): [number, (width: number, save: boolean) => void] {
  const [width, setWidth] = useState(read)
  const set = useCallback((next: number, save: boolean) => {
    setWidth(next)
    if (!save) return
    try { window.localStorage.setItem(KEY, String(next)) } catch { /* private window: the choice lasts this visit */ }
  }, [])
  return [width, set]
}
