import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A value that shows at once as the person sets it, though what holds it (the address, with a whole roadmap to draw again)
 * follows later: two quick ticks both count, and neither flickers. One set from elsewhere, such as by Back or Clear, is taken over.
 * `asHeld`: a value in the one form `held` comes back in, so that what was set is known when it arrives.
 */
export function useAhead<T>(held: T, onSet: (next: T) => void, asHeld: (next: T) => T = next => next): [T, (change: (now: T) => T) => void] {
  const [shown, setShown] = useState(held)
  const latest = useRef(held), sent = useRef<string[]>([]), tell = useRef(onSet), form = useRef(asHeld)
  form.current = asHeld
  tell.current = onSet
  const key = JSON.stringify(held)
  useEffect(() => {
    const at = sent.current.lastIndexOf(key), caughtUp = at === sent.current.length - 1
    sent.current = at < 0 ? [] : sent.current.slice(at + 1)
    // One of several on their way: the last is still to come.
    if (at >= 0 && !caughtUp) return
    latest.current = JSON.parse(key) as T
    setShown(latest.current)
  }, [key])
  const set = useCallback((change: (now: T) => T) => {
    const next = form.current(change(latest.current))
    latest.current = next
    sent.current.push(JSON.stringify(next))
    setShown(next)
    tell.current(next)
  }, [])
  return [shown, set]
}
