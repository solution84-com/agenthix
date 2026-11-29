import { useState } from 'react'
import { Button, ConfirmDialog } from '@agenthix/ui/primitives'

/** "Kernel is waiting for Architect’s answer. Stop waiting? The answer, if it comes, won’t reach this task." */
export function stopWaitingWords(agentName: string, asked: readonly string[]): string {
  const whose = asked.length === 0 ? 'another agent’s answer'
    : asked.length === 1 ? `${asked[0]}’s answer`
    : `${asked.slice(0, -1).join(', ')} and ${asked[asked.length - 1]}’s answers`
  const it = asked.length > 1 ? 'The answers, if they come, won’t' : 'The answer, if it comes, won’t'
  return `${agentName} is waiting for ${whose}. Stop waiting? ${it} reach this task.`
}

/**
 * *Stop waiting*: Dismiss on a task waiting for another agent's answer (the way out that loses nothing silently).
 * It asks first, since the answer will not reach the task after it; hq then cancels the open asks and clears the wait.
 */
export function StopWaiting({ agentName, asked, busy, onStop }: {
  agentName: string
  /** The asked agents of the open asks, by name. */
  asked: readonly string[]
  busy: boolean
  onStop: () => void
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <div className="flex justify-end">
        <Button variant="secondary" disabled={busy} onClick={() => setAsking(true)}>Stop waiting</Button>
      </div>
      <ConfirmDialog
        open={asking} title="Stop waiting for the answer?" description={stopWaitingWords(agentName, asked)} confirmLabel="Stop waiting"
        destructive busy={busy} onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onStop() }}
      />
    </>
  )
}
