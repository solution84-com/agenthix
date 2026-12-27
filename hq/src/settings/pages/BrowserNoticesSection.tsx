import { useState } from 'react'
import { Switch } from '@agenthix/ui/primitives'
import { turnNoticesOff, turnNoticesOn } from '../../notifications/browserNotices'
import { useNoticesState } from '../../notifications/useBrowserNotices'
import { useAttention } from '../../shared/components/AttentionDialog'
import { keepFocus } from '../../shared/keepFocus'

const WORDS = {
  on: 'On. This browser shows a notice when an agent asks you something, while HQ is open in a tab.',
  off: 'Off. A new question shows in the bell and on Home.',
  unasked: 'Off. A new question shows in the bell and on Home.',
  blocked: 'Blocked in this browser. Allow notifications for this site in the browser’s own settings, then turn them on here.',
  unsupported: 'This browser can’t show them here. A new question shows in the bell and on Home.',
} as const

/** Browser notices of new questions, for this browser alone (Home and Questions spec, N4). */
export function BrowserNoticesSection() {
  const state = useNoticesState()
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const toggle = () => {
    keepFocus()
    if (state === 'on') return turnNoticesOff()
    setBusy(true)
    void turnNoticesOn().then(now => {
      // Blocked, the words here say so.
      if (now !== 'on' && now !== 'blocked') attention.show({ title: 'Notices are not on', text: 'The browser’s question was closed without an answer. Turn them on here to be asked again.' })
    }).finally(() => setBusy(false))
  }
  return (
    <div className="flex items-start justify-between gap-4" data-testid="browser-notices">
      <div className="min-w-0">
        <span className="text-body font-medium text-text-primary">New questions</span>
        <p className="mt-0.5 text-small text-text-secondary">{WORDS[state]}</p>
      </div>
      {state !== 'unsupported' && state !== 'blocked' && <Switch on={state === 'on'} label="New questions" disabled={busy} onChange={toggle} />}
      {attention.dialog}
    </div>
  )
}
