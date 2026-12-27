import { useEffect, useMemo, useState } from 'react'
import { localDay } from '../../place/overview/overviewWords'

/**
 * The person's own day: its date, and when it began, as hq's reads of their work take them. A page left open past
 * midnight moves on to the new one.
 */
export function useToday(): { now: Date; args: { today: string; since: string } } {
  const [now, setNow] = useState(() => new Date())
  const args = useMemo(() => ({ today: localDay(now), since: new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString() }), [now])
  useEffect(() => {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
    const timer = setTimeout(() => setNow(new Date()), next - Date.now() + 1000)
    return () => clearTimeout(timer)
  }, [now])
  return { now, args }
}
