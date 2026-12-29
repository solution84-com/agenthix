import { Link } from 'react-router'
import { useQuery, useAction, getConversationComputer, keepComputer, releaseComputer } from 'wasp/client/operations'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { OpenPreview } from './OpenPreview'
import { usePress } from './usePress'
import { releaseWords, waitWords } from './computerWords'

const REFRESH_MS = 10_000
const ACT = `inline-flex shrink-0 items-center text-small font-medium text-text-secondary not-disabled:hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-10 ${FOCUS_RING}`

/**
 * In a conversation, or a task's: its agents' Computer while there is something to know about it, which is that it
 * waits, starts, has an app of theirs to open, or is about to be released. A read that fails shows nothing, since the Computers page says it all.
 */
export function ConversationComputerLine({ conversationId }: { conversationId: string }) {
  const { data } = useQuery(getConversationComputer, { conversationId }, { refetchInterval: REFRESH_MS })
  const keep = useAction(keepComputer)
  const release = useAction(releaseComputer)
  const { busy, press, failure } = usePress()
  const c = data?.computer
  const words = !c ? null
    : c.state === 'WAITING' ? `Waiting for a Computer. ${waitWords(c)}`
      : c.state === 'STARTING' ? 'A Computer is starting.'
        : c.releasedAt ? `The Computer: ${releaseWords(c.releasedAt)}` : null
  if (!data || !c || (!words && data.apps.length === 0)) return null
  return (
    <section aria-label="Computer" data-testid="conversation-computer" className="space-y-1 rounded-xl border border-border bg-card px-3 py-2">
      {data.apps.map(a => <OpenPreview key={a.id} app={a} />)}
      {words && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" className="min-w-0 flex-1 text-small text-text-secondary">{words}</p>
          {data.mayWork && c.state === 'WAITING' && <button type="button" className={ACT} disabled={busy} onClick={() => void press('The agent is still in line for a Computer', () => release({ id: c.id }))}>Leave the line</button>}
          {data.mayWork && c.releasedAt && <button type="button" className={ACT} disabled={busy} onClick={() => void press('The Computer was not kept', () => keep({ id: c.id }))}>Keep it</button>}
          <Link to={`/projects/${encodeURIComponent(data.projectKey)}?tool=computers`} className={ACT}>See it</Link>
          {failure}
        </div>
      )}
    </section>
  )
}
