/** A built-in board's item id in a list panel, a pin and Recent: its project's id and its key. Client-safe. */
import { BUILT_IN_BOARDS } from '../../projects/boardViewRules'

/** A built-in board's item id. */
export const builtInBoardId = (projectId: string, key: string): string => `${projectId}:${key}`

/** The project and built-in board an item id names, or null for a saved board's id or a key that is no built-in one. */
export function readBuiltInBoardId(id: string): { projectId: string; board: (typeof BUILT_IN_BOARDS)[number] } | null {
  const at = id.lastIndexOf(':')
  if (at <= 0) return null
  const board = BUILT_IN_BOARDS.find(b => b.key === id.slice(at + 1))
  return board ? { projectId: id.slice(0, at), board } : null
}

