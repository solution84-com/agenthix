import { useEffect, useRef } from 'react'
import { useSocket } from 'wasp/client/webSocket'

/** Changes told one after another, such as a whole order moving, are read as one. */
const TOGETHER_MS = 300

/**
 * Reads again when any task or milestone of these projects changes (boardNotify.ts says it to each project's room): a page shows
 * what others do to the tasks on it, the subtasks in other projects included. A room the person may not join stays shut.
 */
export function useLivePlan(projectIds: readonly (string | undefined)[], readAgain: () => void): void {
  const { socket, isConnected } = useSocket()
  const latest = useRef(readAgain)
  latest.current = readAgain
  const rooms = [...new Set(projectIds.filter(id => id !== undefined))].sort().join(' ')
  useEffect(() => {
    if (!socket || !isConnected || !rooms) return
    const ids = rooms.split(' ')
    for (const id of ids) socket.emit('subscribeToBoard', id as never)
    let soon: ReturnType<typeof setTimeout> | undefined
    const onUpdate = ({ boardId }: { boardId: string }) => {
      if (!ids.includes(boardId)) return
      clearTimeout(soon)
      soon = setTimeout(() => latest.current(), TOGETHER_MS)
    }
    socket.on('taskUpdated', onUpdate as never)
    return () => { clearTimeout(soon); socket.off('taskUpdated', onUpdate as never) }
  }, [socket, isConnected, rooms])
}
