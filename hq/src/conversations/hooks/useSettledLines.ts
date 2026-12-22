import { useEffect } from 'react'
import type { ConversationMessageView, OperationActivityView } from '../../shared/conversations/protocol'
import { isLive } from './workBarState'
import type { LineCause, ThreadNudges } from './useThreadNudges'

type Now = {
  /** The reply on screen, or null. */
  turnId: string | null
  waiting: ConversationMessageView[]
  /** The work underway; undefined until it has been read. */
  operations: OperationActivityView[] | undefined
}

/** Whether what a line is about is over: the reply ended or another took its place, the message no longer waits, the request was answered, the work ended. */
export function isOver(cause: LineCause, now: Now): boolean {
  if ('turnId' in cause) return cause.turnId !== now.turnId
  if ('waitingId' in cause) return !now.waiting.some(m => m.id === cause.waitingId)
  if (!now.operations) return false
  if ('requestId' in cause) return !now.operations.some(o => o.operationId === cause.requestId && o.state === 'WAITING_FOR_APPROVAL')
  return !now.operations.some(o => o.operationId === cause.workId && isLive(o))
}

/** Takes away each of the thread's lines once what it is about is over, so none is left whose Try again does nothing. */
export function useSettledLines({ nudges, clear }: Pick<ThreadNudges, 'nudges' | 'clear'>, now: Now): void {
  const { turnId, waiting, operations } = now
  useEffect(() => {
    for (const n of nudges) if (n.about && isOver(n.about, { turnId, waiting, operations })) clear(n.key)
  }, [nudges, clear, turnId, waiting, operations])
}
