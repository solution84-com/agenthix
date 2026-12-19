import { useState, type ReactNode } from 'react'
import { updateTaskPlan, useAction } from 'wasp/client/operations'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../../shared/failureWords'
import type { RoadmapCard } from '../../roadmapTypes'
import type { CardMoves } from './RoadmapSections'

/**
 * A card dragged to another milestone, to Operational, or to No milestone (RD6): the task's own change, as its page makes it. Refused, the
 * card stays where it was. One that takes its milestone from what it is under has none of its own to take off, so that is
 * said, and nothing is asked of hq.
 */
export function useCardMoves(cards: readonly RoadmapCard[]): CardMoves & { dialog: ReactNode } {
  const change = useAction(updateTaskPlan)
  const attention = useAttention()
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set())
  const save = (card: RoadmapCard, what: { milestoneId: string | null } | { operational: true }) => {
    setMoving(now => new Set(now).add(card.id))
    void change({ taskId: card.id, ...what })
      .catch((e: unknown) => attention.show({
        title: 'The milestone wasn’t changed', text: pressFailureAnd(e, 'That did not work.'), ...tryAgain(e, () => save(card, what)),
      }))
      .finally(() => setMoving(now => new Set([...now].filter(id => id !== card.id))))
  }
  const move = (card: RoadmapCard, milestoneId: string | null) => {
    if (milestoneId === null && !card.ownMilestone) {
      attention.show({ title: 'The milestone wasn’t changed', text: `${card.key} takes its milestone from the task it is under. Change it there, or take ${card.key} off that task.` })
      return
    }
    save(card, { milestoneId })
  }
  return { moving, move, makeOperational: card => save(card, { operational: true }), cardOf: id => cards.find(c => c.id === id), dialog: attention.dialog }
}
