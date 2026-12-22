import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Where a page's heading takes its "Not up to date" line: the element once drawn, null until then, undefined on a page with no heading. */
export const HeadingLineSlot = createContext<HTMLElement | null | undefined>(undefined)

/**
 * A page's "Not up to date" line, drawn at the right of the page's heading from wherever the page reads: there is room
 * there already, so nothing on the page moves when the line comes or goes. With no heading it is drawn in place.
 */
export function HeadingLine({ children }: { children: ReactNode }) {
  const slot = useContext(HeadingLineSlot)
  if (slot === undefined) return <>{children}</>
  return slot ? createPortal(children, slot) : null
}
