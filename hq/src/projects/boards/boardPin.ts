import { builtInBoardId } from '../../navigation/lists/builtInBoards'
import type { BoardKey } from './useBoardsToolUrl'

/**
 * The item id a board is pinned and recorded by (navigation, places.md L12, L13): a saved board's own id, a built-in
 * one's `<projectId>:<key>`; none for a new view not yet saved, nor before the board is read.
 */
export function boardItemId(projectId: string, board: BoardKey, base: { saved: { id?: string | null } | null } | null | undefined): string | null {
  if (board === 'new' || !base) return null
  if (board === 'state' || board === 'execution') return builtInBoardId(projectId, board)
  return base.saved?.id ?? null
}
