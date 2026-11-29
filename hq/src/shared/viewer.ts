/**
 * Who is looking at the screen, by id, for a piece that names someone as "You" only when it is them (a conversation's
 * last line in the lists). The root shell provides it from the signed-in user; without it nothing is "You".
 */
import { createContext, useContext } from 'react'

export const ViewerContext = createContext<string | null>(null)

export function useViewerId(): string | null {
  return useContext(ViewerContext)
}
