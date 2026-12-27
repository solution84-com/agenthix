import { useState } from 'react'
import { keepFocus } from '../../../shared/keepFocus'
import { Button, ConfirmDialog } from '@agenthix/ui/primitives'

/** "Kernel is waiting for Architect’s answer. Stop waiting? The answer, if it comes, won’t reach this task." */
export function stopWaitingWords(agentName: string, asked: readonly string[]): string {
  const whose = asked.length === 0 ? 'another agent’s answer'
    : asked.length === 1 ? `${asked[0]}’s answer`
    : `${asked.slice(0, -1).join(', ')} and ${asked[asked.length - 1]}’s answers`
  const it = asked.length > 1 ? 'The answers, if they come, won’t' : 'The answer, if it comes, won’t'
  return `${agentName} is waiting for ${whose}. Stop waiting? ${it} reach this task.`
}

/** A person's question stays theirs to answer: only the task stops waiting for it. */
export const stopWaitingForPersonWords = (agentName: string): string =>
  `${agentName} is waiting for an answer to its question. Stop waiting? The question stays open, and ${agentName} gets the answer the next time it runs this task.`

/**
 * *Stop waiting*: Dismiss on a task waiting for an answer (the way out that loses nothing silently).
 * It asks first, saying what becomes of the answer; hq then cancels the open asks of other agents and clears the wait.
 */
export function StopWaiting({ agentName, asked, forPerson = false, busy, onStop }: {
  agentName: string
  /** The asked agents of the open asks, by name. */
  asked: readonly string[]
  /** It waits for a person's answer, and for no agent's. */
  forPerson?: boolean
  busy: boolean
  onStop: () => void
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <div className="flex justify-end">
        <Button variant="secondary" disabled={busy} onClick={() => { keepFocus(); setAsking(true) }}>Stop waiting</Button>
      </div>
      <ConfirmDialog
        open={asking} title="Stop waiting for the answer?" description={forPerson ? stopWaitingForPersonWords(agentName) : stopWaitingWords(agentName, asked)} confirmLabel="Stop waiting"
        busy={busy} onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onStop() }}
      />
    </>
  )
}
