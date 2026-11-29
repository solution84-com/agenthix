import { useState } from 'react'
import { answerAgentJoinRequest } from 'wasp/client/operations'
import { PanelItemAction, useAttention } from '@agenthix/ui/primitives'
import { actionErrorText } from '../../../conversations/hooks/threadState'

/**
 * A project admin's answer to *Ask a Storefront admin* (collaboration, section 3), from the request under Needs you:
 * *Add to Storefront* (its stored label) and *Not now*. The request names no conversation and no person; the press
 * is checked against the admin's own authority. Once answered, hq marks it handled and the panel reads it again. A
 * press that fails is the dialog (handler 1): a request whose conversation is gone says so, with nothing to retry.
 */
export function AgentJoinRequestActions({ notificationId, addLabel }: { notificationId: string; addLabel: string | null }) {
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const answer = async (choice: 'add' | 'not_now') => {
    setBusy(true)
    try {
      await answerAgentJoinRequest({ notificationId, answer: choice })
    } catch (err) {
      const status = (err as { statusCode?: number } | null)?.statusCode
      attention.show({
        title: choice === 'add' ? 'The agent was not added' : 'The request was not answered',
        text: actionErrorText(err, "HQ didn't answer."),
        ...(status === 404 || status === 403 ? {} : { retry: () => void answer(choice) }),
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="flex items-center gap-1.5" data-testid="agent-join-request-actions">
      <PanelItemAction look="primary" disabled={busy} onClick={() => void answer('add')}>{addLabel ?? 'Add'}</PanelItemAction>
      <PanelItemAction disabled={busy} onClick={() => void answer('not_now')}>Not now</PanelItemAction>
    </span>
  )
}
