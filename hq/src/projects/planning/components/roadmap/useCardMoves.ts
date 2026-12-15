import { useState, type ReactNode } from 'react'
import { updateTaskPlan, useAction } from 'wasp/client/operations'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../../../shared/failureWords'
import type { CardMoves } from './RoadmapSections'

/** A card dragged to another milestone (RD6): the task's own change, as its page makes it. Refused, the card stays where it was. */
export function useCardMoves(): CardMoves & { dialog: ReactNode } {
  const change = useAction(updateTaskPlan)
  const attention = useAttention()
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set())
  const move = (taskId: string, milestoneId: string) => {
    setMoving(now => new Set(now).add(taskId))
    void change({ taskId, milestoneId })
      .catch((e: unknown) => attention.show({
        title: 'The milestone wasn’t changed', text: pressFailureWords(e, 'That did not work.'), retry: () => move(taskId, milestoneId),
      }))
      .finally(() => setMoving(now => new Set([...now].filter(id => id !== taskId))))
  }
  return { moving, move, dialog: attention.dialog }
}
