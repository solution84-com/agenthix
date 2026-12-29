import { createContext } from 'react'

/**
 * Why the place shown waits for its site or its files, in words, as of the time given; null while it doesn't. A read
 * or a message its site didn't take says this in place of the site's silence, since the screen knows the cause.
 */
export const PlaceWaits = createContext<((now: Date) => string) | null>(null)
