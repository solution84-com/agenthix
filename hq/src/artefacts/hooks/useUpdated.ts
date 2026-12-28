import { useEffect, useState } from 'react'
import { updatedWords } from '../artefactWords'

/** "Updated just now", kept current while the view is open. */
export function useUpdated(iso: string | null): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => { setNow(new Date()) }, [iso])
  return updatedWords(iso, now)
}
