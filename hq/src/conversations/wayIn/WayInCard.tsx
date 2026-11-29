import { useContext, useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import { useQuery, getWayInFacts, answerWayIn } from 'wasp/client/operations'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FOCUS_RING, useAttention } from '@agenthix/ui/primitives'
import type { WayIn } from '@agenthix/core'
import { ThreadNudgesContext, threadLine } from '../hooks/useThreadNudges'
import { actionErrorText } from '../hooks/threadState'
import { failedTitle, wayInView, type WayInButton } from './wayInCardState'

/**
 * The way in for an agent asked for work in a project it is not in (collaboration, section 3): hq's card, written
 * from the refused admission, with *Bring Ledger in*, *Add to Storefront* or *Ask a Storefront admin* as this viewer
 * may press them now (`getWayInFacts`). Someone else's press reaches the card as a changed message, and the facts are
 * read again then. A failed press is a line after the thread's last message (handler 9), the dialog outside one.
 */
export function WayInCard({ conversationId, messageId, text, wayIn }: { conversationId: string; messageId: string; text: string; wayIn: WayIn }) {
  const facts = useQuery(getWayInFacts, { conversationId, messageId })
  const refetch = facts.refetch
  const settled = `${wayIn.state}:${(wayIn.broughtIn ?? []).join(',')}`
  useEffect(() => { void refetch() }, [settled, refetch])
  const nudges = useContext(ThreadNudgesContext)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  // Nothing is offered on facts that could not be read: the card's words and hq's lines beside it still say what is so.
  const view = wayInView(wayIn, facts.error ? null : facts.data ?? null)

  const press = (b: WayInButton) => {
    const key = `way-in-${messageId}-${b.kind}`
    const run = async () => {
      nudges?.clear(key)
      setBusy(true)
      try {
        await answerWayIn({ conversationId, messageId, answer: b.kind, ...(b.kind === 'bring_in' ? { bringInAgentId: b.agentId } : {}) })
      } catch (err) {
        const why = actionErrorText(err, "HQ didn't answer.")
        const title = failedTitle(b, wayIn)
        if (nudges) nudges.push({ key, text: threadLine(title, why), retry: () => void run() })
        else attention.show({ title, text: why, retry: () => void run() })
      } finally {
        setBusy(false)
      }
      void refetch()
    }
    void run()
  }

  return (
    <div data-testid="way-in-card" data-state={wayIn.state} className="flex flex-col gap-2 py-1">
      <p className="text-body text-text-primary">{text}</p>
      {view.buttons.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {view.buttons.map((b, i) => (
            <button
              key={b.kind === 'bring_in' ? b.agentId : b.kind}
              type="button"
              disabled={busy}
              onClick={() => press(b)}
              className={`rounded-lg px-3 py-1.5 text-small font-medium disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-10 ${FOCUS_RING} ${i === 0 ? BUTTON_PRIMARY : BUTTON_SECONDARY}`}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
      {view.waiting && (
        <p data-testid="way-in-waiting" className="flex items-center gap-1.5 text-small text-text-muted">
          <Clock size={14} aria-hidden /> {view.waiting}
        </p>
      )}
      {view.reason && <p data-testid="way-in-reason" className="text-small text-text-muted">{view.reason}</p>}
    </div>
  )
}
