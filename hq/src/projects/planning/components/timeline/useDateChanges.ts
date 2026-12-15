import type { ReactNode } from 'react'
import { setTaskSchedule, updateTaskPlan, useAction } from 'wasp/client/operations'
import type { PlanChange } from '@agenthix/ui/timeline'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../../shared/failureWords'
import type { PlanCard } from '../../planCards'

/** The two changes a drag makes: a task's plan, as its page changes it, and when its agent is set to start. Refused, the bar stands where it was. */
export function useDateChanges(): { changePlan: (task: PlanCard, change: PlanChange) => void; changeStart: (task: PlanCard, at: Date) => void; dialog: ReactNode } {
  const plan = useAction(updateTaskPlan), start = useAction(setTaskSchedule)
  const attention = useAttention()
  const said = (title: string, change: () => Promise<unknown>): void => {
    void change().catch((e: unknown) => attention.show({ title, text: pressFailureAnd(e, 'That did not work.'), ...tryAgain(e, () => said(title, change)) }))
  }
  return {
    changePlan: (task, change) => said('The dates weren’t changed', () => plan({ taskId: task.id, ...change })),
    changeStart: (task, at) => said('The start time wasn’t changed', () => start({ taskId: task.id, at: at.toISOString() })),
    dialog: attention.dialog,
  }
}
