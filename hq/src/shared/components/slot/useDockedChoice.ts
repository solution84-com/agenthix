import { useCallback, useState } from 'react'
import { readDockedChoice, writeDockedChoice } from './slotState'

const store = (): Storage | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

/** Docked or floating, one choice for every place, kept in this browser and restored on reload (P7, R6). */
export function useDockedChoice(): [boolean, (docked: boolean) => void] {
  const [docked, setDocked] = useState(() => {
    const s = store()
    try { return s ? readDockedChoice(s) : true } catch { return true }
  })
  const set = useCallback((next: boolean) => {
    setDocked(next)
    const s = store()
    try { if (s) writeDockedChoice(s, next) } catch { /* storage unavailable: the choice lasts for this page only */ }
  }, [])
  return [docked, set]
}
