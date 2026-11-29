import type { ReactNode } from 'react'
import { waitsForAnswer } from './agentAskWords'

/**
 * A task's Now with its asks under it. A task waiting for another agent's answer has no run state of its own to show
 * (hq parks it blocked, which Now would draw as a failure with Dismiss): its asks say it, alone.
 */
export function NowOrAsks({ task, now, asks }: {
  task: { runState: string; runStateReason: string | null }
  now: ReactNode
  asks: ReactNode
}) {
  return <>{!waitsForAnswer(task) && now}{asks}</>
}
