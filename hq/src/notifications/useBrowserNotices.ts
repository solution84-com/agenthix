import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from 'wasp/client/auth'
import { getNotifications, useQuery } from 'wasp/client/operations'
import { askingNow, CHOICE_CHANGED, firstToTell, noticesState, tell, type NoticesState } from './browserNotices'
import type { NotificationItem } from './notificationKinds'

/** A page the person is looking at tells of it in the bell, and says so first, so that no page behind it does too. */
const WAIT_MS = 1_000

/** Whether this browser gives notices, kept with the person's choice in this page and in others. */
export function useNoticesState(): NoticesState {
  const [state, setState] = useState(noticesState)
  useEffect(() => {
    const again = () => setState(noticesState())
    // Allowing or blocking it in the browser's own settings says nothing to a page: read again on coming back to it.
    const on = [CHOICE_CHANGED, 'storage', 'focus']
    for (const name of on) window.addEventListener(name, again)
    return () => { for (const name of on) window.removeEventListener(name, again) }
  }, [])
  return state
}

/** Tells of each question that comes in while the page is open and the person is elsewhere (N4), once. */
export function useBrowserNotices(): void {
  const navigate = useNavigate()
  // The frame is there on the sign-in page too, where HQ is asked nothing.
  const { data: person } = useAuth()
  const personId = person?.id ?? null
  const { data } = useQuery(getNotifications, undefined, { enabled: personId !== null })
  const on = useNoticesState() === 'on'
  // Those there when the page opened are no news.
  const known = useRef<Set<string> | null>(null)
  const go = useRef(navigate)
  go.current = navigate
  useEffect(() => { known.current = null }, [personId])
  useEffect(() => {
    if (!data || personId === null) return
    const asking = askingNow(data as NotificationItem[])
    if (known.current === null) { known.current = new Set(asking.map(n => n.id)); return }
    const fresh = asking.filter(n => !known.current!.has(n.id))
    for (const n of fresh) {
      known.current.add(n.id)
      if (!on) continue
      if (document.hasFocus()) { firstToTell(n.id); continue }
      setTimeout(() => { if (firstToTell(n.id)) tell(n, () => { if (n.actionUrl) go.current(n.actionUrl) }) }, WAIT_MS)
    }
  }, [data, on, personId])
}
