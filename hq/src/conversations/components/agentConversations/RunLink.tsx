import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FOCUS_RING } from '@agenthix/ui/primitives'

/**
 * *run ›* after a message's time, in an agent conversation (the unit's agent conversations spec, *Only messages*):
 * the run that wrote it, opened on the Runs screen, where its tool calls load from the site. hq names a run only on
 * an agent conversation's messages, to its readers; every other message is left as it is.
 */
export function withRunLink(meta: ReactNode, words: readonly { runId?: string }[]): ReactNode {
  const runId = words.find(w => w.runId)?.runId
  if (!runId) return meta
  return (
    <>{meta}<span aria-hidden> · </span><Link to={`/runs/${encodeURIComponent(runId)}`} className={`rounded text-link hover:underline ${FOCUS_RING}`}>run ›</Link></>
  )
}
