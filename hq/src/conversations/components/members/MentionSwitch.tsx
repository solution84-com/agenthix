import { useState } from 'react'
import { setAgentsAnswerOnlyWhenMentioned } from 'wasp/client/operations'
import { ShowAttention } from '@agenthix/ui/attention'
import { Switch } from '@agenthix/ui/primitives'
import { actionErrorText } from '../../hooks/threadState'

export const MENTION_SWITCH = 'Agents answer only when mentioned'
export const mentionSwitchLine = (on: boolean) =>
  on ? 'On: only the agents a message mentions answer it' : 'Off: the lead decides which agent answers each message'
export const ONLY_ADMINS_CHANGE = 'Only admins can change this'

/**
 * *Agents answer only when mentioned* (collaboration, section 7), in Members: its state from the header's read, changed
 * by an admin; shown to a member as a refused control with the reason (handler 11). A change that failed opens the
 * dialog saying why (handler 1), the switch left as hq has it.
 */
export function MentionSwitch({ conversationId, on, admin }: { conversationId: string; on: boolean; admin: boolean }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const change = async (next: boolean) => {
    setBusy(true)
    try {
      await setAgentsAnswerOnlyWhenMentioned({ conversationId, on: next })
    } catch (err) {
      setProblem(actionErrorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="mt-3 border-t border-border-subtle px-2 pt-3" data-testid="mention-switch">
      <div className="flex items-start gap-3 rounded-xl border border-border bg-card px-3 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-small font-medium text-text-primary">{MENTION_SWITCH}</p>
          <p className="text-micro text-text-muted">{mentionSwitchLine(on)}</p>
          {!admin && <p className="text-micro text-text-muted">{ONLY_ADMINS_CHANGE}</p>}
        </div>
        <div className="pt-0.5">
          <Switch on={on} label={MENTION_SWITCH} disabled={busy} onChange={(next) => void change(next)}
            refusal={admin ? undefined : { reason: ONLY_ADMINS_CHANGE }} />
        </div>
      </div>
      <ShowAttention kind="alert" text={problem} title="The setting was not changed" onClose={() => setProblem(null)} />
    </section>
  )
}
